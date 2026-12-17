import {fmtCompact, safeNum, cleanText, fmtFull, fmtNativeFull, fmtCurrentFull, fmtQuote, fmtShares, fmtPnLFull, cashSigned, sparklinePath, dateOrdinal, logSwallowed, fetchWithTimeout, SYNC_TIMEOUT_MS, configureCurrency, currencyCode, currencyRate, currencySymbol, displayMoney} from './util.js';
import {computeHoldings, buildPositionRows, cashCorrectionPlan, applyTradeEdit, applyCashLogEdit} from './calc.js';
import {mergePullPrices} from './price-merge.js';
import {KEYS, readRaw, writeRaw, removeKey, readJSON, writeJSON, isQuotaError, runMigrations, LS, setStorageNamespace, storageNamespace} from './store.js';
import {buildSyncPayload, classifySyncError, normalizeSyncTs, syncContentEqual, SYNC_FIELDS} from './sync.js';
import {escapeHtml, emptyStateHTML, renderAlertItem, alertSignature} from './render.js';
import {searchSymbols} from './symbols.js';
import {PLAN_DEFAULTS, WD_FIELDS, readPlan as readPlanOf, setPlanText, computeWithdrawal} from './plan.js';
import {renderMarketRegime} from './market-trend-view.js';
import {regimeFromChartPayload, chartDataGranularity} from './regime.js';
import {renderTrendChart} from './trend-chart.js';
import {SETTINGS_PANEL_IDS, SETTINGS_FOCUS_IDS, parseSyncConfig, syncHealthSummary} from './settings.js';
import {pushedKeysOf as pushedKeysList, pendingDirtyKeys, shouldSkipPush, planPullSync, planConflictHeal} from './sync-engine.js';
import {buildBackupPayload, planBackupImport} from './backup.js';
import {brandBadgeHTML} from './brand-mark.js';
import {CORE_SYMBOLS, CORE_TARGETS, TARGET_STATE, LEG_STATE_KEY, PRICE_SYMBOLS, ETF_NAMES as CORE_ETF_NAMES, ETF_COLOR_TOKENS} from './portfolio-config.js';
import {parseDcaBatch} from './dca-batch.js';
import {policyBenchmarkSeries, benchmarkComparison} from './policy-benchmark.js';
import {firstCloseInYear, lastCloseInYear} from './price-history.js';

/** 标的的"代表色"：持仓标的用资产色，其它（比如加密现货）用中性色。
    原先只写在观察列表那个 IIFE 里，搜索结果行够不着 —— 提到顶层共用。 */
/* 会话过期/未登录的自愈：任何 /api/* 回 401 就回登录页。
   必要性：门禁上线后，老设备本地没有会话 cookie —— App 壳子还能从 SW 缓存打开，
   但行情接口会 401。没有这段的话界面会"能开但没数据"，看着像坏了。 */
(function guardUnauthorized(){
  if(typeof window==='undefined'||window.__wtGuard)return;
  window.__wtGuard=true;
  var orig=window.fetch;
  window.fetch=function(input,init){
    var p=orig.apply(this,arguments);
    try{
      var u=String(typeof input==='string'?input:(input&&input.url)||'');
      if(u.indexOf('/api/')>=0&&u.indexOf('/api/login')<0){
        p.then(function(res){if(res&&res.status===401)location.replace('/login')},function(){});
      }
    }catch(e){logSwallowed("guardUnauthorized",e)}
    return p;
  };
})();
/* ===== 多用户：本地存储按账号分区 =====
   必须在任何 localStorage 读写之前执行，所以放在模块体最前面（只依赖同步读 cookie）。 */
(function initStorageNamespace(){
  try{
    var m=document.cookie.match(/(?:^|;\s*)wt_uid=(\d+)/);
    setStorageNamespace(m?m[1]:'');
    /* 老版本的无前缀数据属于"主账号"(user 1)：只搬一次，且只搬到 u1，
       别的账号在这台设备上登录时不会继承到主人的本机数据。 */
    if(!localStorage.getItem('wealth_ns_migrated_v1')){
      var legacy=[],i;
      for(i=0;i<localStorage.length;i+=1){var k=localStorage.key(i);if(k&&k.indexOf('wealth_')===0)legacy.push(k)}
      if(m&&m[1]==='1'){for(i=0;i<legacy.length;i+=1){var v=localStorage.getItem(legacy[i]);if(v!=null&&localStorage.getItem('u1:'+legacy[i])==null)localStorage.setItem('u1:'+legacy[i],v)}}
      localStorage.setItem('wealth_ns_migrated_v1','1');
    }
  }catch(e){logSwallowed("initStorageNamespace",e)}
})();
function symColor(sym){
  if(String(sym)==='BTC')return getComputedStyle(document.documentElement).getPropertyValue('--muted').trim();
  return getAssetColor(WATCH_HELD_OF[sym]||sym);
}
import {buildAlerts, renderAlerts, getCurrentAlerts, markAlertsSeen, updateBellBadge, badgeCountOf, badgeSupported, applyAppBadge} from './alerts-view.js';
import {formatHealthTime, renderSyncHealthView, applySyncBar, syncClockText as syncClockTime, syncFailureText, SYNC_KEY_LABELS, openConflictModal, syncBannerView, applySyncBanner, bindSyncBanner, bindHealthJump} from './sync-view.js';
import {configureWatchUI, paintWatchSort, renderWatch, renderWatchManage, renderHoldings, initWatchUI, updateSidebarPrices, capCellHTML, capLabelFor, updateCapCells} from './watch-ui.js';
import {configurePortfolioView, renderMetricsTop, renderMetricsPnl, renderHoldingsBody, renderGoalProgress, renderDrawdownPanel, renderPricePills, renderCashTotals} from './portfolio-view.js';
import {configureSettingsView, bindShellControls, bindSettingsPanel, bindHaptics, haptic, loadAccent, loadTheme, toggleTheme, togglePrivacy, openMobileSettings, openAdvancedSettings, setMobileSettings} from './settings-view.js';
import {showBusyToast, enableSheetDrag, showApproval} from './sheets.js';
import {initF7Shell} from './f7-shell.js';
import {initTableSearch} from './table-search.js';
import {bindRecordSegments} from './record-segments.js';
import {portfolioTotals, dailyChange, goalProgress, forecastGoalYear, pickDashboardSignal, drawdownLine, summaryRows} from './portfolio.js';
import {disciplineMonths, monthlyPnl, portfolioStateAt, annualMatrix, totalDeposits, heatColorFor, donutSlices, equitySeries, equityCurveHtml, bindEquityCurve} from './charts.js';
import {tradeImpact} from './trade-impact.js';
import {CRYPTO_NAMES, FALLBACK_NAMES, cleanName as cleanNameOf, compactWatchName, quotePrice, historyOf, hi52Of, searchRowPrice, pricePillHTML} from './watch-view.js';
import {TRADE_SYMBOLS, normalizeTrades as normalizeTradesIn, normalizeCashLogs as normalizeCashLogsIn, normalizeActivities as normalizeActivitiesIn, parseSchwabCSV as parseSchwabCSVIn, parseCSVRow, parseMoneyValue, csvSkipSummary} from './records-import.js';
import {HOME_TIME_ZONE, MARKET_TIME_ZONE, MARKET_SESSION_LABELS, zonedDateParts, zonedDate, marketDate, marketClock, localDate, normalizeDateValue} from './time.js';
import {selectTrades, buildTradeRows, selectCashLogs, buildCashLogRows, cashTotals, dataPageTotals, matchRowText, searchCountText} from './rows.js';
import {normalizeWatchlist, toggleWatch, addWatch, removeWatch, moveWatch, toWatchRows, toHoldingRows, collectQuoteSymbols, toExposureRows, WATCH_DEFAULTS, WATCH_HELD_OF, resolveHeldSymbol, mergeWatchlist, splitByHolding, quotesStale} from './watch.js';
var LSKEY=KEYS.dashboard,PRICE_KEY=KEYS.prices,TRADE_KEY=KEYS.trades,CB_KEY=KEYS.cash,CLOG_KEY=KEYS.cashLog;var cashBalance=0,cashLog=[];


var state=Object.assign({monthlyDCA:2000,roadmapStart:'2025-01',roadmapAge:27,targetGoal:2500000,displayCurrency:'USD'},TARGET_STATE);
var recordSegmentControl=null;


var trades=[],livePrices={},liveChanges={},liveSources={},liveQuoteData={},tradeIdCounter=0;
var usdCnyRate=0,usdCnyAsOf=0,fxRequest=null,fxHistoryRequest=null,fxHistory=[],fxHistoryAsOf=0,fxFromCache=false;
var FX_LOCAL_CACHE='wealth_fx_usd_cny_v1';
/* v394：最近一次算出来的组合汇总（total / pct 等）。手机状态栏只读它，不重算 ——
   累计收益率只能有一个口径（portfolioTotals），两处各算一遍迟早对不上。 */
var lastPortfolioTotals=null;

var APP_BUILD='v536';var APP_DATA_VERSION=6;


function normalizeTrades(list){return normalizeTradesIn(list,ETF_SYMS)}
function normalizeCashLogs(list){return normalizeCashLogsIn(list)}
function normalizeActivities(list){return normalizeActivitiesIn(list)}

function createBackupData(){return buildBackupPayload({appDataVersion:APP_DATA_VERSION,date:new Date().toISOString(),state:normalizeState(state),trades:trades,cashBalance:safeNum(cashBalance),cashLog:cashLog,activities:normalizeActivities(JSON.parse(readRaw(ACTIVITY_KEY)||'[]')),exitPortfolio:readRaw('exit_portfolio')||'',watchlist:normalizeWatchlist(watchList),prices:JSON.parse(readRaw(PRICE_KEY)||'{}'),theme:document.documentElement.dataset.theme||'light',accent:document.documentElement.dataset.accent||'forest'})}





/* ===== 格式化工具 ===== */





function chinaDate(d){return zonedDate(d,HOME_TIME_ZONE)}







function fmt$(n){n=displayMoney(n);if(!isFinite(n))return currencySymbol()+'—';if(Math.abs(n)>=1e6)return currencySymbol()+(n/1e6).toFixed(2)+'M';if(Math.abs(n)>=1e3)return currencySymbol()+(n/1e3).toFixed(0)+'K';return currencySymbol()+n.toLocaleString(currencyCode()==='CNY'?'zh-CN':'en-US',{maximumFractionDigits:0})}



/* 可用现金 = 记账现金 + 卖出所得 − 买入支出。
   ⚠️ 隐含不变量：**cashBalance 必须恒等于 Σ 现金流水**（入金/出金/股息/权利金/修正 每个入口都必须
   "改 cashBalance" 与 "写 cashLog" 成对出现；买卖股票**不动** cashBalance，它们的现金影响由这里的
   +卖出 −买入 体现）。破这条不变量，总资产/累计收益/月度收益会同时错，而且很难查。
   e2e 的 flows-data 覆盖了主要路径（入金和买入后的现金数字）。 */
function getNetCash(){var ts=0,tb=0;trades.forEach(function(t){var a=Math.abs(t.shares)*t.price;if(t.shares<0)ts+=a;else tb+=a});return cashBalance+ts-tb}
function animateVal(el,to){if(!el)return;var from=parseFloat(el.dataset.v||"0")||0;el.dataset.v=to;if(el._raf){cancelAnimationFrame(el._raf);el._raf=0}if(!isFinite(to)||Math.abs(to-from)<0.005){el.textContent=fmtFull(to);return}var start=Date.now(),dur=360;function step(){var t=Math.min(1,(Date.now()-start)/dur);var v=from+(to-from)*(1-Math.pow(1-t,3));el.textContent=fmtFull(v);if(t<1){el._raf=requestAnimationFrame(step)}else{el._raf=0}}step()}


function fmtPct(n){if(isNaN(n)||!isFinite(n))return'-';return(n*100).toFixed(1)+'%'}


var ETF_NAMES=CORE_ETF_NAMES,ETF_SYMS=TRADE_SYMBOLS,ALL_SYMS=TRADE_SYMBOLS;
function legTargets(){var o={};Object.keys(LEG_STATE_KEY).forEach(function(s){o[s]=state[LEG_STATE_KEY[s]]});return o}




function getAssetColor(sym){var css=getComputedStyle(document.documentElement),token=ETF_COLOR_TOKENS[sym];return token?css.getPropertyValue(token).trim():css.getPropertyValue('--muted').trim()}






var _sidebarDirty=true;
function updateSidebar(force){
  updateMobStatusBar();
  if(!force && !document.body.classList.contains('drawer-open')){_sidebarDirty=true;return}
  _sidebarDirty=false;
  var holdings={},totalV=0,hasAny=false,slices=[];
  for(var i=0;i<trades.length;i++){var t=trades[i],sym=t.symbol;if(!holdings[sym])holdings[sym]={shares:0};holdings[sym].shares+=Number(t.shares)}
  for(var sym in holdings){var h=holdings[sym];if(h.shares<=0)continue;var v=h.shares*(livePrices[sym]||0);if(v>0){slices.push({sym:sym,value:v});totalV+=v;hasAny=true}}
  /* 总资产走共享口径（portfolioTotals.totalAssets = 持仓市值 + 净现金）。 */
  var nc=getNetCash(),sbTotals=portfolioTotals({hasPriced:hasAny,totalValue:totalV,netCash:nc});animateVal(document.getElementById('sbValue'),sbTotals.totalAssets);document.getElementById('sbHoldVal').textContent=fmtFull(totalV);document.getElementById('sbCashVal').textContent=fmtFull(nc);
  var dcaEl=document.getElementById('sbDCACalendar');if(dcaEl){var buyTrades=trades.filter(function(t){return t.shares>0});var months=new Set();buyTrades.forEach(function(t){months.add(t.date.slice(0,7))});var n=months.size+1,marketYM=marketDate(),marketYear=Number(marketYM.slice(0,4)),marketMonth=Number(marketYM.slice(5,7)),nextYear=marketMonth===12?marketYear+1:marketYear,nextMonth=marketMonth===12?1:marketMonth+1;dcaEl.innerHTML=fmtSepHtml('下次定投 '+nextYear+'年'+nextMonth+'月 · 第'+n+'次')}
}





/* ===== 价格获取 & 缓存 ===== */


function readPriceCache(){var value=readJSON(PRICE_KEY,{});return value&&typeof value==='object'&&!Array.isArray(value)?value:{}}
var cachePrice=function(symbol,data){var c=readPriceCache();c[symbol]=data;if(!writeJSON(PRICE_KEY,c))console.warn('cachePrice failed')}


var priceReq={};
async function fetchPriceImpl(symbol){var cached=readPriceCache(),quoteSymbol=PRICE_SYMBOLS[symbol]||symbol;try{var r=await fetchWithTimeout('/api/price?symbol='+encodeURIComponent(quoteSymbol)+'&range=1mo');if(r.ok){var j=await r.json(),result=j.ok&&j.data&&j.data.chart&&j.data.chart.result&&j.data.chart.result[0],m=result&&result.meta,quote=result&&result.indicators&&result.indicators.quote&&result.indicators.quote[0],history=quote&&Array.isArray(quote.close)?quote.close.map(Number).filter(function(v){return isFinite(v)&&v>0}).slice(-20):[];if(m&&m.regularMarketPrice>0){var prevClose=Number(m.previousClose);if(!(prevClose>0))prevClose=history.length>1?history[history.length-2]:m.regularMarketPrice;return{price:m.regularMarketPrice,prevClose:prevClose,change:m.regularMarketPrice-prevClose,hi52:m.fiftyTwoWeekHigh||0,history:history,historyRange:'1mo',source:'yahoo',time:Date.now()}}}}catch(e){console.log('Yahoo error',symbol,e)}try{var r2=await fetchWithTimeout('https://qt.gtimg.cn/q=us'+symbol.toUpperCase());if(r2.ok){var t=await r2.text();var m2=t.match(/"([^"]+)"/);if(m2){var p=m2[1].split('~'),pr=parseFloat(p[3]),prev=parseFloat(p[4]),hi52=parseFloat(p[48]);if(pr>0)return{price:pr,prevClose:prev,change:pr-prev,hi52:hi52||0,history:cached[symbol]&&cached[symbol].history||[],historyRange:cached[symbol]&&cached[symbol].historyRange||'',source:'tencent',time:Date.now()}}}}catch(e2){console.log('Tencent error',symbol,e2)}if(cached[symbol])return Object.assign({},cached[symbol],{source:'缓存',time:cached[symbol].time||cached[symbol].ts});return null}


function pricePill(sym,price,change,source){return pricePillHTML(sym,price,change,source)}
/* v311：同一个标的的并发取价合成一次请求（启动时 refreshPrices 会被调到两次） */function fetchPrice(symbol){var k=String(symbol);if(priceReq[k])return priceReq[k];var p=fetchPriceImpl(symbol);priceReq[k]=p.then(function(r){priceReq[k]=null;return r},function(e){priceReq[k]=null;throw e});return priceReq[k]}
/* ===== v307 行情总线 ===== 这些代码在观察列表那条链路里是加密现货，在持仓这条链路里是美股代码（v384 起第三腿是 IBIT，不再是 Grayscale 的 BTC ETF），两条链路不是同一个标的，所以互不覆盖。 */var holdingsFetchedAt=0;
var CRYPTO_CODES={BTC:1,ETH:1,BNB:1,HYPE:1,SOL:1,XRP:1,DOGE:1,ADA:1,AVAX:1,LINK:1,LTC:1,DOT:1,TRX:1,XLM:1,TON:1,BCH:1,ETC:1,UNI:1,ATOM:1,NEAR:1,APT:1,ARB:1,OP:1,FIL:1,HBAR:1,ICP:1,ALGO:1,VET:1,AAVE:1,INJ:1,SEI:1,TIA:1,TAO:1,KAS:1,GRT:1,SAND:1,MANA:1,CRV:1,MKR:1,LDO:1,ENS:1,WLD:1,ENA:1,ONDO:1,JUP:1,BONK:1,WIF:1,PYTH:1,POL:1,RUNE:1,SHIB:1,PEPE:1,CRO:1,ZEC:1,XMR:1,EOS:1,FLOW:1,CHZ:1,GALA:1,IMX:1,AXS:1,THETA:1,RENDER:1};function isFreshQuote(sym,maxAge){var q=liveQuoteData[sym];if(!q||!(Number(q.price)>0))return false;var t=Number(q.time)||Number(q.asOf)||0;return !!t&&(Date.now()-t)<maxAge}function mirrorQuoteIntoLive(sym,q){try{if(!q)return;var price=Number(q.price);if(!(price>0))return;if(CRYPTO_CODES[String(sym||'').toUpperCase()])return;var prev=Number(q.prevClose);livePrices[sym]=price;liveQuoteData[sym]=Object.assign({},liveQuoteData[sym],{price:price,prevClose:prev,change:prev>0?price-prev:null,source:q.source||"yahoo",time:Number(q.asOf)||Date.now()});if(prev>0)liveChanges[sym]=price-prev;liveSources[sym]=q.source==='tencent'?'腾讯':q.source==='yahoo'?'Yahoo':(q.source||'Yahoo');}catch(e){logSwallowed("mirrorQuoteIntoLive",e)}}
/* v398：实时报价合并写回价格缓存 —— 否则缓存/云端永远停在旧日期，同步一拉就把实时价盖回去。
   只更新行情字段，history/historyRange 等已有字段原样保留（侧栏迷你走势靠它）。 */
function cacheQuoteBatch(quotes){
  try{
    var cached=readPriceCache(),changed=false;
    Object.keys(quotes||{}).forEach(function(sym){
      var q=quotes[sym];if(!q)return;
      var key=String(sym||'').toUpperCase();if(CRYPTO_CODES[key])return;
      var price=Number(q.price);if(!(price>0))return;
      var time=Number(q.asOf)||Date.now(),cur=cached[key]||{};
      if((Number(cur.time)||0)>time)return;
      if(Number(cur.time)===time&&Number(cur.price)===price)return;
      var next=Object.assign({},cur,{price:price,time:time,source:q.source||cur.source||'yahoo'});
      var prev=Number(q.prevClose);if(prev>0){next.prevClose=prev;next.change=price-prev}
      var hi=Number(q.hi52);if(hi>0)next.hi52=hi;
      cached[key]=next;changed=true;
    });
    if(changed)writeJSON(PRICE_KEY,cached);
  }catch(e){logSwallowed("cacheQuoteBatch",e)}
}
async function refreshPrices(){


  var el=document.getElementById("hmPricesCompact");  var syms=CORE_SYMBOLS.slice();  var fetched=false;  await Promise.all(syms.map(async function(sym){    var manual=readPriceCache()[sym];    if(manual&&manual.source==='manual'&&Number(manual.price)>0){livePrices[sym]=Number(manual.price);liveSources[sym]='手动';return}    if(CRYPTO_CODES[sym]&&!isFreshQuote(sym,5*60*1000)){      var d=await fetchPrice(sym);      if(d&&d.source!=='缓存'&&Number(d.price)>0){        var oldP=(readPriceCache()[sym]||{}).price;        livePrices[sym]=d.price;liveQuoteData[sym]=d;liveSources[sym]=d.source==='tencent'?'腾讯':d.source==='yahoo'?'Yahoo':d.source;        if(d.change!=null&&d.change!==0)liveChanges[sym]=d.change;else if(oldP&&oldP!==d.price)liveChanges[sym]=d.price-oldP;        cachePrice(sym,d);fetched=true;      }    }  }));  if(!syms.some(function(s){var q=liveQuoteData[s];return q&&Number(q.price)>0})&&!fetched){    if(el){el.setAttribute('aria-busy','true');el.innerHTML='<div class="ds-skeleton" aria-hidden="true"><i></i><i></i><i></i></div>'}    return;  }  if(el){el.setAttribute('aria-busy','false');el.innerHTML=syms.map(function(sym){    var q=liveQuoteData[sym]||{},price=Number(q.price)||Number(livePrices[sym])||0;    if(!(price>0))return '<span class="price-pill" data-sym="'+sym+'" style="cursor:pointer"><span class="pp-sym">'+sym+'</span><span style="color:var(--orange)">--</span></span>';    var prev=Number(q.prevClose);    return pricePill(sym,price,prev>0?price-prev:liveChanges[sym],liveSources[sym]||q.source||'');  }).join('')}


  updatePortfolio();updateSidebar();updateSidebarPrices();renderHoldings();
  ensureCoreSparklines();

  /* 行情刷新后顺手重算「当月组合收益」—— 当月那一格用的是实时价，不重算就比首页慢一拍。
     内部用 JSON 比对，值没变就是空操作，不会来回重绘。 */
  try{if(logPnlMonths.length)refreshMonthlyPnl()}catch(e){logSwallowed("refreshMonthlyPnl",e)}


}

/* v496：为核心 ETF（QQQM/VGT/SMH）按需补齐近 1 个月日线迷你走势（只写 history/hi52，不覆盖实时价总线）。 */
var sparkReq={};
var SPARK_TTL_MS=6*60*60*1000;
function ensureCoreSparklines(){
  var cache=readPriceCache();
  CORE_SYMBOLS.forEach(function(sym){
    if(sparkReq[sym])return;
    var cur=cache[sym]||{};
    var hasHist=Array.isArray(cur.history)&&cur.history.length>=5;
    var fresh=hasHist&&(Date.now()-(Number(cur.historyAt)||0)<SPARK_TTL_MS);
    if(fresh)return;
    sparkReq[sym]=fetchPrice(sym).then(function(d){
      if(!d||!Array.isArray(d.history)||d.history.length<2)return;
      var latest=readPriceCache();
      var prev=latest[sym]||{};
      var merged=Object.assign({},prev,{history:d.history,historyRange:'1mo',historyAt:Date.now()});
      if(Number(d.hi52)>0&&!(Number(merged.hi52)>0))merged.hi52=Number(d.hi52);
      if(!(Number(merged.price)>0)&&Number(d.price)>0)merged.price=Number(d.price);
      latest[sym]=merged;
      writeJSON(PRICE_KEY,latest);
      liveQuoteData[sym]=Object.assign({},liveQuoteData[sym],{history:d.history,historyRange:'1mo',historyAt:Date.now()});
      try{updateSidebarPrices();renderWatch()}catch(e){logSwallowed("ensureCoreSparklines:render",e)}
    }).catch(function(e){logSwallowed("ensureCoreSparklines",e)}).then(function(){sparkReq[sym]=null});
  });
}





/* v370：行情自动刷新 —— 定时器与"切回前台"共用这一条路径。
   以前 setInterval 直接调 refreshPrices，而 refreshPrices 只对加密标的正经取数（VGT/SMH 只是把内存里
   那份重画一遍），于是**股票价在页面停留期间根本不会更新**（v307 合并行情总线时的遗留）；切回前台也只
   同步、不刷行情。现在统一走 refreshMarket()（自带 60 秒冷却防连点），收尾仍由 refreshPrices 负责。 */
var QUOTE_STALE_MS=5*60*1000;
function autoRefreshQuotes(){return Promise.resolve().then(function(){return refreshMarket(false)}).then(function(){try{return refreshPrices()}catch(e){logSwallowed("autoRefreshQuotes",e)}}).catch(function(e){logSwallowed("autoRefreshQuotes",e)})}
/* 切回前台：只在这份行情确实"旧了"的时候补一次，避免每次切页都打请求。 */
function refreshQuotesIfStale(){try{if(!quotesStale(watchFetchedAt,Date.now(),QUOTE_STALE_MS))return;autoRefreshQuotes()}catch(e){logSwallowed("refreshQuotesIfStale",e)}}
var holdSort={col:'value',asc:false};function sortHoldRows(rows){var c=holdSort.col,a=holdSort.asc;return rows.sort(function(x,y){var vx=c==='sym'?x.sym:c==='value'?x.value||0:c==='pnl'?x.unrealPnL||0:c==='pnlPct'?x.pnlPct||0:0;var vy=c==='sym'?y.sym:c==='value'?y.value||0:c==='pnl'?y.unrealPnL||0:c==='pnlPct'?y.pnlPct||0:0;if(typeof vx==='string')return a?vy.localeCompare(vx):vx.localeCompare(vy);return a?vx-vy:vy-vx})}

/* v306：给 dailyChange 组装行情入参（现价 / 昨收 / 每股涨跌），三处调用共用 */
function buildDailyQuotes(){var q={};var keys=Object.keys(livePrices||{});keys.forEach(function(s){var d=(liveQuoteData&&liveQuoteData[s])||{};var price=Number(d.price)||Number(livePrices[s])||0;q[s]={price:price,prevClose:Number(d.prevClose)||0,change:Number(liveChanges[s])||0}});return q}

function loadFxCache(){try{var c=JSON.parse(readRaw(FX_LOCAL_CACHE)||'null');if(!c||!(Number(c.rate)>0)||Date.now()-(Number(c.savedAt)||0)>24*60*60*1000)return;usdCnyRate=Number(c.rate);usdCnyAsOf=Number(c.asOf)||Number(c.savedAt);fxHistory=Array.isArray(c.history)?c.history:[];fxHistoryAsOf=Number(c.historyAsOf)||0;fxFromCache=true}catch(e){logSwallowed('loadFxCache',e)}}
function saveFxCache(){try{LS.setItem(FX_LOCAL_CACHE,JSON.stringify({rate:usdCnyRate,asOf:usdCnyAsOf,history:fxHistory,historyAsOf:fxHistoryAsOf,savedAt:Date.now()}))}catch(e){logSwallowed('saveFxCache',e)}}
function fxRateForMonth(ym){/* v444：历史汇率没覆盖到的月份用最新可用汇率兜底，绝不返回 null —— 否则人民币视图会把整段资产曲线判成缺数据。 */if(state.displayCurrency!=='CNY')return 1;var fallback=usdCnyRate>0?usdCnyRate:(fxHistory.length?Number(fxHistory[fxHistory.length-1].rate):0);if(!fxHistory.length)return fallback>0?fallback:null;var target=String(ym)+'-31',found=null;for(var i=0;i<fxHistory.length;i+=1){var row=fxHistory[i];if(row&&row.date<=target&&Number(row.rate)>0)found=Number(row.rate);else if(row&&row.date>target)break}return found>0?found:(fallback>0?fallback:null)}
function renderCurrencyInfo(){var code=state.displayCurrency==='CNY'?'CNY':'USD',rate=Number(usdCnyRate);var mcb=document.getElementById('msCurrencyBtn');if(mcb){mcb.textContent=code;mcb.setAttribute('aria-label','切换显示币种，当前 '+code)}
document.querySelectorAll('#currencySwitch [data-currency]').forEach(function(btn){var on=btn.getAttribute('data-currency')===code;btn.classList.toggle('active',on);btn.setAttribute('aria-pressed',String(on))});var detail=rate>0?('USD/CNY '+rate.toFixed(4)+(fxFromCache?' · 本地缓存':'')):'汇率不可用';var note=document.getElementById('currencyRateNote');if(note)note.innerHTML=fmtSepHtml('只切换资产估值与分析显示；成交录入仍使用美元 · '+detail);var text=(code==='CNY'?'人民币计价':'美元计价')+' · '+detail;var mobile=document.getElementById('msTotalCny'),desktop=document.getElementById('hmCnyEquivalent');if(mobile)mobile.innerHTML=fmtSepHtml(text);if(desktop)desktop.innerHTML=fmtSepHtml(text)}
/* v442：云端把 state 拉下来后，设置面板里的输入框必须跟着变 —— 以前只改了内存里的 state，输入框还停在旧值。 */function syncStateInputs(){try{var d=document.getElementById('monthlyDCAInput');if(d&&document.activeElement!==d)d.value=(state.monthlyDCA===undefined||state.monthlyDCA===null)?2000:state.monthlyDCA;var ra=document.getElementById('roadmapAgeInput');if(ra&&document.activeElement!==ra)ra.value=state.roadmapAge||27;var tg=document.getElementById('targetGoalInput');if(tg&&document.activeElement!==tg)tg.value=state.targetGoal||2500000;var rs=String(state.roadmapStart||'2025-01'),ry=document.getElementById('roadmapStartYear'),rm=document.getElementById('roadmapStartMonth');if(ry)ry.value=rs.slice(0,4);if(rm)rm.value=String(Number(rs.slice(5,7))||1);var tl=document.getElementById('targetLabel');if(tl)tl.textContent=fmt$(state.targetGoal||2500000)}catch(e){logSwallowed('syncStateInputs',e)}}
function refreshCurrencyViews(){bumpUiRev();configureCurrency(state.displayCurrency,usdCnyRate);renderCurrencyInfo();try{updatePortfolio()}catch(e){logSwallowed('refreshCurrencyViews',e)}try{renderCashLog();renderActivity();renderAnnualMatrix();refreshMonthlyPnl();queueEquityCurve();updateAlerts();renderWatch();renderHoldings();refreshAttribution();scheduleDailyPnl()}catch(e){logSwallowed('refreshCurrencyViews',e)}try{if(window.__renderMarketTrend)window.__renderMarketTrend()}catch(e){logSwallowed('refreshCurrencyViews:trend',e)}}
function toggleDisplayCurrency(){setDisplayCurrency(state.displayCurrency==='CNY'?'USD':'CNY')}
function setDisplayCurrency(code){var next=String(code).toUpperCase()==='CNY'?'CNY':'USD';if(next===state.displayCurrency)return;state.displayCurrency=next;if(next==='CNY'&&!(usdCnyRate>0)){var _note=document.getElementById('currencyRateNote');if(_note)_note.textContent='正在换算…';refreshUsdCny().then(refreshCurrencyViews);ensureFxHistory()}else{refreshCurrencyViews()}}
function ensureFxHistory(){if(fxHistoryRequest)return fxHistoryRequest;if(fxHistory.length&&Date.now()-fxHistoryAsOf<24*60*60*1000)return Promise.resolve(fxHistory);fxHistoryRequest=fetchWithTimeout('/api/fx?base=USD&quote=CNY&range=max').then(function(r){if(!r.ok)throw new Error('HTTP '+r.status);return r.json()}).then(function(data){if(!data||!data.ok||!Array.isArray(data.history)||!data.history.length)throw new Error('历史汇率不可用');fxHistory=data.history.map(function(row){return{date:String(row.date||''),rate:Number(row.rate)||0}}).filter(function(row){return/^\d{4}-\d{2}-\d{2}$/.test(row.date)&&row.rate>0});fxHistoryAsOf=Number(data.asOf)||Date.now();if(Number(data.rate)>0){usdCnyRate=Number(data.rate);usdCnyAsOf=fxHistoryAsOf}saveFxCache();refreshCurrencyViews();return fxHistory}).catch(function(error){logSwallowed('ensureFxHistory',error);return[]}).then(function(out){fxHistoryRequest=null;return out},function(){fxHistoryRequest=null;return[]});return fxHistoryRequest}
function refreshUsdCny(){if(fxRequest)return fxRequest;fxRequest=fetchWithTimeout('/api/fx?base=USD&quote=CNY').then(function(r){if(!r.ok)throw new Error('HTTP '+r.status);return r.json()}).then(function(data){if(!data||!data.ok||!(Number(data.rate)>0))throw new Error('汇率不可用');usdCnyRate=Number(data.rate);usdCnyAsOf=Number(data.asOf)||Date.now();fxFromCache=false;saveFxCache();refreshCurrencyViews();if(state.displayCurrency==='CNY')ensureFxHistory()}).catch(function(error){logSwallowed('refreshUsdCny',error);if(!(usdCnyRate>0))usdCnyRate=0;fxFromCache=usdCnyRate>0;refreshCurrencyViews()}).then(function(){fxRequest=null},function(){fxRequest=null});return fxRequest}


/* ===== 持仓渲染 ===== */


/* v250：持仓视图层需要三个宿主函数（资产色 / 行情胶囊 / 金额缩写），index.js 里都在用，改为注入 */
configurePortfolioView({getAssetColor:getAssetColor,pricePill:pricePill,fmtMoney:fmt$});
function updatePortfolio(){
  _tabRev.holding=_uiRev;
  _tabRev.data=0;
  _tabRev.console=0;
  _tabRev.analysis=0;


  var holdingsPack=computeHoldings(trades),holdings=holdingsPack.holdings,totalBuys=holdingsPack.totalBuys,totalInvested=holdingsPack.totalInvested,totalRealized=holdingsPack.totalRealized;
  var rowsPack=buildPositionRows(holdings,livePrices),rows=rowsPack.rows,totalCost=rowsPack.totalCost,totalValue=rowsPack.totalValue,hasPriced=rowsPack.hasPriced,unpriced=rowsPack.unpriced;


  rows.sort(function(a,b){return(b.value||-1)-(a.value||-1)});


  rows=sortHoldRows(rows);


  var totalPnLUnreal=hasPriced?totalValue-totalCost:null;


  /* 累计股息：股息是真实收益（只是以现金形式躺着），要计入累计收益 —— 否则会和「纪律热力图」的当月收益对不上 */
  var dividendTotal=0;try{dividendTotal=(cashLog||[]).reduce(function(s,l){return String((l&&l.type)||'').indexOf('股息')>=0?s+(Number(l&&l.amount)||0):s},0)}catch(e){logSwallowed("dividendTotal",e)}
  /* v394：累计收益率的分母＝累计入金（与年度复盘 CAGR 同源；见 charts.totalDeposits） */
  var totals=portfolioTotals({hasPriced:hasPriced,totalValue:totalValue,totalCost:totalCost,totalInvested:totalInvested,totalRealized:totalRealized,dividend:dividendTotal,netCash:getNetCash(),deposits:totalDeposits(cashLog)});
  lastPortfolioTotals=totals;
  var totalPnL=totals.total,totalPct=totals.pct;


  


  renderMetricsTop(document,{hasPriced:hasPriced,totalValue:totalValue,totals:totals});
  renderCurrencyInfo();


  var daily=dailyChange(rows,buildDailyQuotes(),trades,marketDate()),dailyChg=daily.change,dailyPct=daily.pct;renderMetricsPnl(document,{hasPriced:hasPriced,totalPnL:totalPnL,totalPct:totalPct,unpriced:unpriced,totalPnLUnreal:totalPnLUnreal,totalRealized:totalRealized,dividendTotal:dividendTotal,dailyChg:dailyChg,dailyPct:dailyPct});














  holdRowsCache=rows;
  renderHoldingsBody(document,rows);








  updateDonutChart(rows);updateSidebar();updateSidebarPrices();updateHoldCash();updateDCA();updateDashboardWidgets();updatePnlSummary();updateTradeList();updateAlerts();try{updateTradeEstimate()}catch(e){logSwallowed('tradeImpactRefresh',e)}


  var target=state.targetGoal||2500000,totalAssets=totalValue+getNetCash();var goal=goalProgress(totalAssets,target),pctVal=goal.pct,gap=goal.gap;
  var nowD=new Date();
  var forecast=forecastGoalYear({currentAssets:totalAssets,targetGoal:target,monthlyDca:Number(state.monthlyDCA)||0,annualReturn:0.10,nowYear:nowD.getFullYear(),nowMonth:nowD.getMonth()+1});

  renderGoalProgress(document,{pctVal:pctVal,gap:gap,hasPriced:hasPriced,totalAssets:totalAssets,target:target,forecast:forecast});
  try{renderDashboardSignal(rows,totalValue)}catch(e){logSwallowed('renderDashboardSignal',e)}


  // Rebalance alert


  // 距高点回撤


  var ddLines=[],hasPrice=false;


  ETF_SYMS.forEach(function(sym){


    var cp=livePrices[sym];if(!cp||cp<=0)return;hasPrice=true;
    var key='peak_'+sym,peakP=parseFloat(readRaw(key)||'0');
    var cd=JSON.parse(readRaw(PRICE_KEY)||'{}');
    var line=drawdownLine(sym,cp,peakP,cd[sym]&&cd[sym].hi52);if(!line)return;
    LS.setItem(key,line.peak.toString());
    ddLines.push(line)
  


  });


  renderDrawdownPanel(document,{lines:ddLines});





  renderPricePills(document,{symbols:ETF_SYMS,prices:livePrices,changes:liveChanges,sources:liveSources});
  /* v370：仪表盘的资产曲线跟着排一次（内部 JSON 比对 + 300ms 去抖，值没变就是空操作） */
  queueEquityCurve();
  /* 行情刷新后顺带更新年度再平衡，避免面板停在“添加持仓后自动计算”的初始文案 */
  try{if(window.__doRebalance)window.__doRebalance()}catch(e){logSwallowed('updatePortfolio:rebalance',e)}





}





function updateDonutChart(rows){var canvas=document.getElementById("chartDonut"),legend=document.getElementById("donutLegend");var pack=donutSlices(rows);if(pack.reason!=='ok'){if(legend)legend.innerHTML='';CORE_SYMBOLS.forEach(function(sym){var k=sym.charAt(0)+sym.slice(1).toLowerCase();var el=document.getElementById('sb'+k+'Current');if(el)el.textContent='当前 —';var del=document.getElementById('desk'+k+'Current');if(del)del.textContent='当前 —';var dif=document.getElementById('desk'+k+'Diff');if(dif){dif.textContent='—';dif.className=''}});return}var priced=pack.slices,total=pack.total,slices=priced.map(function(row){var color=getAssetColor(row.sym);return {sym:row.sym,value:row.value,pct:row.value/total,color:color}});var slicePct={};slices.forEach(function(s){slicePct[s.sym]=s.pct});var targetMap={QQQM:50,VGT:30,SMH:20};CORE_SYMBOLS.forEach(function(sym){var k=sym.charAt(0)+sym.slice(1).toLowerCase();var cur=(slicePct[sym]||0)*100;var txt='当前 '+cur.toFixed(1)+'%';var el=document.getElementById('sb'+k+'Current');if(el)el.textContent=txt;var del=document.getElementById('desk'+k+'Current');if(del)del.textContent=txt;var dif=document.getElementById('desk'+k+'Diff');if(dif){var delta=cur-(targetMap[sym]||0);dif.textContent=(delta>=0?'+':'')+delta.toFixed(1)+'%';dif.className=Math.abs(delta)<2?'is-flat':delta>0?'is-over':'is-under'}});['sbAllocStrip','deskAllocStrip'].forEach(function(sid){var strip=document.getElementById(sid);if(strip){CORE_SYMBOLS.forEach(function(sym){var bar=strip.querySelector('.'+sym.toLowerCase());if(bar)bar.style.flex=Math.max(1,((slicePct[sym]||0)*100)).toFixed(1)})}});if(canvas&&canvas.offsetParent!==null){var dpr=window.devicePixelRatio||1,size=220;canvas.width=size*dpr;canvas.height=size*dpr;canvas.style.width=size+"px";canvas.style.height=size+"px";var ctx=canvas.getContext("2d");ctx.scale(dpr,dpr);ctx.clearRect(0,0,size,size);var cx=size/2,cy=90,r=82,angle=-Math.PI/2;slices.forEach(function(s){var slice=s.pct*2*Math.PI;ctx.beginPath();ctx.moveTo(cx,cy);ctx.arc(cx,cy,r,angle,angle+slice);ctx.closePath();ctx.fillStyle=s.color;ctx.fill();ctx.strokeStyle="rgba(255,255,255,.3)";ctx.lineWidth=1;ctx.stroke();angle+=slice});var dark=document.documentElement.dataset.theme==="dark";ctx.beginPath();ctx.arc(cx,cy,52,0,2*Math.PI);var grd=ctx.createRadialGradient(cx,cy,45,cx,cy,60);grd.addColorStop(0,dark?"#222522":"#faf9f5");grd.addColorStop(1,dark?"#1a1d1a":"#f0ede5");ctx.fillStyle=grd;ctx.fill();ctx.fillStyle=dark?"#e4e4e0":"#1a1a1a";ctx.font="bold 20px "+getComputedStyle(document.body).fontFamily;ctx.textAlign="center";ctx.fillText(fmt$(total),cx,cy-2);ctx.font="10px sans-serif";ctx.fillStyle=dark?"#999":"#777";ctx.fillText("总市值",cx,cy+14)}if(!legend)return;var h='<div class="alloc-blocks">';slices.forEach(function(s){var pctNum=s.pct*100;h+='<div class="alloc-block'+(pctNum<14?' is-compact':'')+'" style="--c:'+s.color+';--w:'+pctNum.toFixed(1)+'" title="'+s.sym+' '+pctNum.toFixed(1)+'%"><b>'+pctNum.toFixed(0)+'%</b><span>'+s.sym+'</span></div>'});h+='</div>';legend.innerHTML=h}var rebalanceMode="swap";function updateRebalance(rows,totalValue){
  var el=document.getElementById('rebalanceBody');if(!el)return;
  if(!rows.length||!totalValue){el.innerHTML='<div class="rb-empty">添加持仓后自动计算再平衡方案</div>';return}
  var target=legTargets();
  var diffs=[];ETF_SYMS.forEach(function(sym){var cv=rows.reduce(function(s,r){return r.sym===sym&&r.priced?s+r.value:s},0);var tv=totalValue*(target[sym]||0);var diff=tv-cv;diffs.push({sym:sym,curPct:(cv/totalValue*100)||0,tgtPct:(target[sym]||0)*100,diff:diff,price:livePrices[sym]||0})});
  var maxDev=Math.max.apply(null,diffs.map(function(d){return Math.abs(d.curPct-d.tgtPct)}));
  if(maxDev<2){el.innerHTML='<div class="rb-balanced">✓ 已平衡（偏差 &lt; 2%）</div>';return}
  if(rebalanceMode==='inject'){
    var bi=diffs.filter(function(d){return d.diff>0.01});
    if(!bi.length){el.innerHTML='<div class="rb-balanced">✓ 已平衡</div>';return}
    var underPctSum=bi.reduce(function(s,d){return s+(target[d.sym]||0)},0);
    var curUnderPctSum=bi.reduce(function(s,d){return s+d.curPct/100},0);
    var S=underPctSum>curUnderPctSum?totalValue*(underPctSum-curUnderPctSum)/(1-underPctSum):0;
    var h='<div class="rb-subtitle">注资买入（不卖持仓）</div><div class="rb-list">';
    bi.forEach(function(d){
      var x=target[d.sym]*(totalValue+S)-(totalValue*d.curPct/100);if(x<0)x=0;
      var sh=d.price>0?x/d.price:0;
      h+='<div class="rb-row is-buy" data-sym="'+d.sym+'"><div class="rb-left"><div class="rb-sym-row"><i class="rb-dot"></i><strong class="rb-sym">'+d.sym+'</strong><span class="rb-badge">买入</span></div><div class="rb-flow">'+d.curPct.toFixed(1)+'% → '+d.tgtPct.toFixed(0)+'%</div></div><div class="rb-right"><strong class="rb-amt">+'+fmtFull(x)+'</strong>'+(sh>0?'<span class="rb-sh">'+sh.toFixed(2)+' 股</span>':'')+'</div></div>';
    });
    h+='</div><div class="rb-total"><span>需注入新资金</span><strong>'+fmtFull(S)+'</strong></div>';
    var availCash=Math.max(0,getNetCash()),netNew=Math.max(0,S-availCash);
    if(availCash>0){
      h+=netNew>0.01
        ? '<div class="rb-cash-gap">现有可用现金 <b>'+fmtFull(availCash)+'</b>，抵扣后还需额外入金 <strong>'+fmtFull(netNew)+'</strong></div>'
        : '<div class="rb-cash-gap is-covered">现有可用现金 <b>'+fmtFull(availCash)+'</b> 已足够覆盖，无需额外入金</div>';
    }
    var si=diffs.filter(function(d){return d.diff<-0.01});
    if(si.length)h+='<div class="rb-note">注资后 '+si.map(function(d){return d.sym}).join('、')+' 占比会被自然稀释</div>';
    el.innerHTML=h;return;
  }
  var buys=diffs.filter(function(d){return d.diff>0.01}).sort(function(a,b){return b.diff-a.diff}),sells=diffs.filter(function(d){return d.diff<-0.01}).sort(function(a,b){return a.diff-b.diff});
  var h2='<div class="rb-list">';var totalSell=0,totalBuy=0;
  sells.forEach(function(d){
    totalSell+=Math.abs(d.diff);var dev=(d.curPct-d.tgtPct).toFixed(1);var p=d.price||livePrices[d.sym]||0;var sh=p>0?Math.abs(d.diff)/p:0;
    h2+='<div class="rb-row is-sell" data-sym="'+d.sym+'"><div class="rb-left"><div class="rb-sym-row"><i class="rb-dot"></i><strong class="rb-sym">'+d.sym+'</strong><span class="rb-badge">超配 '+dev+'%</span></div><div class="rb-flow">'+d.curPct.toFixed(1)+'% → '+d.tgtPct.toFixed(0)+'%</div></div><div class="rb-right"><strong class="rb-amt">卖出 '+fmtFull(Math.abs(d.diff))+'</strong>'+(sh>0?'<span class="rb-sh">约 '+sh.toFixed(2)+' 股</span>':'')+'</div></div>';
  });
  buys.forEach(function(d){
    totalBuy+=d.diff;var dev=(d.tgtPct-d.curPct).toFixed(1);var p=d.price||livePrices[d.sym]||0;var sh=p>0?d.diff/p:0;
    h2+='<div class="rb-row is-buy" data-sym="'+d.sym+'"><div class="rb-left"><div class="rb-sym-row"><i class="rb-dot"></i><strong class="rb-sym">'+d.sym+'</strong><span class="rb-badge">欠配 '+dev+'%</span></div><div class="rb-flow">'+d.curPct.toFixed(1)+'% → '+d.tgtPct.toFixed(0)+'%</div></div><div class="rb-right"><strong class="rb-amt">买入 '+fmtFull(d.diff)+'</strong>'+(sh>0?'<span class="rb-sh">约 '+sh.toFixed(2)+' 股</span>':'')+'</div></div>';
  });
  h2+='</div>';
  if(totalBuy>0||totalSell>0)h2+='<div class="rb-total"><span>换仓总额</span><strong>'+fmtFull(Math.max(totalBuy,totalSell))+'</strong></div>';
  if(!buys.length&&!sells.length)h2='<div class="rb-balanced">✓ 已平衡</div>';
  el.innerHTML=h2;
}





/* ===== 数据持久化 ===== */


function normalizeState(s){if(!s||typeof s!=='object')s={};return Object.assign({monthlyDCA:s.monthlyDCA!==undefined?s.monthlyDCA:2000,dcaOverride:s.dcaOverride||{month:'',amount:0},roadmapStart:s.roadmapStart||'2025-01',roadmapAge:s.roadmapAge!==undefined?s.roadmapAge:27,targetGoal:s.targetGoal!==undefined?s.targetGoal:2500000,displayCurrency:'USD',plan:(s.plan&&typeof s.plan==='object')?s.plan:null},TARGET_STATE)}
function loadState(){try{var s=readRaw(LSKEY);if(s)return normalizeState(JSON.parse(s))}catch(e){logSwallowed("loadState",e)}return normalizeState({})}


function saveState(){bumpUiRev();try{LS.setItem(LSKEY,JSON.stringify(state));markDirty('state');autoPushDebounce();LS.setItem(LSKEY+'_theme',document.documentElement.dataset.theme)}catch(e){if(isQuotaError(e))alert('存储空间不足，请导出数据后清理旧记录')}}


// ---- DCA (定投) ----


/* ===== DCA 定投 ===== */


function getEffectiveDCA(){var ov=state.dcaOverride,ym=marketDate().slice(0,7);if(ov&&ov.month===ym&&ov.amount>0)return ov.amount;return (state.monthlyDCA===undefined||state.monthlyDCA===null)?2000:(Number(state.monthlyDCA)||0)}


function updateDCA(){var dca=getEffectiveDCA(),baseAmt=(state.monthlyDCA===undefined||state.monthlyDCA===null)?2000:(Number(state.monthlyDCA)||0);var baseEl=document.getElementById('dcaBaseAmt');if(baseEl)baseEl.innerHTML=escapeHtml(fmt$(baseAmt)+'/月')+'<span class="ui-sep" aria-hidden="true"></span>本月';var alloc=legTargets(),els={},sum=0;ETF_SYMS.forEach(function(s){var amt=dca*alloc[s];sum+=amt;els['dca'+s]=document.getElementById('dca'+s);if(els['dca'+s])els['dca'+s].textContent=fmt$(amt)});var ds=document.getElementById('dcaStatus');if(ds)checkDCAStatus(ds);updateMobileDcaSummary(dca)}
function updateMobileDcaSummary(target){
  var ym=marketDate().slice(0,7);
  var invested=trades.filter(function(t){return t.shares>0&&t.date.slice(0,7)===ym&&CORE_SYMBOLS.indexOf(t.symbol)>=0}).reduce(function(s,t){return s+t.shares*t.price},0);
  var pct=target>0?invested/target*100:0;
  var whole=function(n){return fmt$(safeNum(n))};
  var inv=document.getElementById('mobileDcaInvested'),tar=document.getElementById('mobileDcaTarget'),pe=document.getElementById('mobileDcaPct'),bar=document.getElementById('mobileDcaProgress');
  if(inv)inv.textContent=whole(invested);
  if(tar)tar.textContent=whole(target);
  if(pe)pe.textContent=Math.round(pct)+'%';
  if(bar)bar.style.width=Math.max(0,Math.min(100,pct))+'%';
  var batchBtn=document.getElementById('btnDcaBatch');
  if(batchBtn)batchBtn.textContent=pct>=90?'继续记录':'记录成交';
  var sum=CORE_SYMBOLS.reduce(function(total,sym){return total+(safeNum(state[LEG_STATE_KEY[sym]])||0)},0)||1;
  var stops=[],offset=0;
  CORE_SYMBOLS.forEach(function(sym){
    var idp=sym.charAt(0)+sym.slice(1).toLowerCase();
    var ratio=safeNum(state[LEG_STATE_KEY[sym]])||0;
    var pctEl=document.getElementById('mobileDca'+idp+'Pct');
    var amtEl=document.getElementById('mobileDca'+idp+'Amt');
    var sidePct=document.getElementById('sb'+idp+'Pct');
    if(pctEl)pctEl.textContent=Math.round(ratio*100)+'%';
    if(amtEl)amtEl.textContent=whole(target*ratio);
    if(sidePct){
      var pctText=Math.round(ratio/sum*100)+'%';
      if(sidePct.firstChild&&sidePct.firstChild.nodeType===3)sidePct.firstChild.nodeValue=pctText;
      else sidePct.insertBefore(document.createTextNode(pctText),sidePct.firstChild);
    }
    var color=getAssetColor(sym),end=offset+ratio/sum*100;
    stops.push(color+' '+offset+'% '+end+'%');
    offset=end;
  });
  var mini=document.querySelector('.sb-mini-donut');
  if(mini)mini.style.background='conic-gradient('+stops.join(',')+')';
}


function checkDCAStatus(el){el=el||document.getElementById('dcaStatus');if(!el)return;var dca=getEffectiveDCA();if(dca<=0){el.innerHTML='<span style="color:var(--muted);">⚙️ 定投总额为 $0，请在侧边栏设置</span>';el.style.background='var(--surface)';return}var ym=marketDate().slice(0,7),buys=trades.filter(function(t){return t.shares>0&&t.date.slice(0,7)===ym&&CORE_SYMBOLS.indexOf(t.symbol)>=0});if(!buys.length){el.innerHTML='<span style="color:var(--orange);">⏳ 本月尚未开始定投</span>';el.style.background='linear-gradient(135deg,rgba(204,125,42,.08),transparent)';return}var bySym={};buys.forEach(function(t){bySym[t.symbol]=(bySym[t.symbol]||0)+t.shares*t.price});var total=CORE_SYMBOLS.reduce(function(sum,sym){return sum+(bySym[sym]||0)},0);var complete=total>=dca*0.9;if(complete){el.innerHTML='✅ 已完成 · 总额 '+fmt$(total)+'/'+fmt$(dca);el.style.background='var(--accent)';el.style.color='#fff'}


  else{if(total>0){el.innerHTML='⏳ 进行中 · '+fmt$(total)+'/'+fmt$(dca)+' ('+(total/dca*100).toFixed(0)+'%)';el.style.background='var(--orange)';el.style.color='#fff'}else{el.innerHTML='⏳ 本月待执行';el.style.background='rgba(204,125,42,.15)';el.style.color='var(--orange)'}}}


// ---- 日志页 ----


var ACTIVITY_KEY=KEYS.activity;


/* ===== 活动日志 ===== */


function addActivity(action,detail){bumpUiRev();var acts=[];try{acts=JSON.parse(readRaw(ACTIVITY_KEY)||'[]')}catch(e){logSwallowed("addActivity",e)}acts.push({id:Date.now(),date:localDate(),time:new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}),action:action,detail:detail||''});if(acts.length>200)acts=acts.slice(-200);LS.setItem(ACTIVITY_KEY,JSON.stringify(acts));markDirty('activities');renderActivity();autoPushDebounce()}


function renderActivity(){var el=document.getElementById('activityLog');if(!el)return;var acts=normalizeActivities(JSON.parse(readRaw(ACTIVITY_KEY)||'[]'));var ac=document.getElementById('activityCount');if(ac)ac.textContent=acts.length?String(acts.length):'';if(!acts.length){el.innerHTML='<div class="table-empty">暂无操作记录</div>';return}el.innerHTML=acts.slice().reverse().map(function(a){var kind=a.action.indexOf('买入')>=0?'buy':a.action.indexOf('卖出')>=0?'sell':a.action.indexOf('入金')>=0?'deposit':a.action.indexOf('出金')>=0?'withdraw':'note',icon=kind==='buy'||kind==='deposit'?'<path d="m5 12 4 4 10-10"/>':kind==='sell'||kind==='withdraw'?'<path d="M6 6l12 12M18 6 6 18"/>':'<path d="M12 7v5l3 2"/><circle cx="12" cy="12" r="9"/>';return'<div class="activity-item"><span class="activity-mark '+kind+'"><svg viewBox="0 0 24 24" aria-hidden="true">'+icon+'</svg></span><div class="activity-body"><div class="activity-title">'+escapeHtml(a.action)+'</div>'+(a.detail?'<div class="activity-detail">'+escapeHtml(a.detail)+'</div>':'')+'</div><span class="activity-time">'+escapeHtml(a.date.slice(5)+' '+a.time)+'</span><button class="trade-del" data-act="'+a.id+'" aria-label="删除这条日志">×</button></div>'}).join('')}


/* ===== v366 月度收益（口径 A：当月**整个组合**的收益）=====
   收益额 = 月末总资产 − 月初总资产 − 当月入金（总资产含现金）；
   收益率 = 收益额 ÷ 加权在场资金（Modified Dietz，按每笔入金待了几天加权）。
   口径与「年度归因」完全一致 —— 详见 charts.js 的 monthlyPnl 注释。
   要历史月线 → 复用 fetchMaxData（请求级缓存，重复调用不重复打网）；
   算完用 JSON 比对，值没变就不重绘 —— 否则"重绘 → 再拉 → 再重绘"会自己转圈。 */
var logPnl=null,logPnlJson='',logPnlMonths=[];

/** '2026-01' 的上一个月 → '2025-12'（月初资产要用上月末的价）。 */
function prevYmOf(ym){var y=Number(String(ym).slice(0,4)),m=Number(String(ym).slice(5,7));return m===1?(y-1)+'-12':y+'-'+String(m-1).padStart(2,'0')}

/** 从 range=max 的响应里，取"每个标的、每月最后一个交易日"的收盘价。 */
function buildPriceByMonth(list,syms,months){
  var out={};
  syms.forEach(function(s,i){
    var d=list[i];
    var r=d&&d.ok&&d.data&&d.data.chart&&d.data.chart.result&&d.data.chart.result[0];
    if(!r)return;
    var ts=r.timestamp||[];
    var q=r.indicators&&r.indicators.quote&&r.indicators.quote[0];
    var cs=(q&&q.close)||[];
    var map={};
    months.forEach(function(ym){
      for(var j=ts.length-1;j>=0;j-=1){
        var v=Number(cs[j]);
        if(!(v>0))continue;
        if(marketDate(new Date(ts[j]*1000)).slice(0,7)===ym){map[ym]=v;break}
      }
    });
    /* 当月还没走完 → 用**实时价**（跟首页同一个价）。日线收盘会慢一天，
       不改的话"当月那一格"和首页的累计收益会差出一天的价格（用户看到的就是这个差）。 */
    var curYm=marketDate().slice(0,7);
    var live=Number(livePrices[s])||Number(watchQuotes&&watchQuotes[s]&&watchQuotes[s].price)||0;
    if(live>0)map[curYm]=live;
    out[s]=map;
  });
  return out;
}

/** 拉历史 → 算月度收益 → 结果变了才重绘。 */
function refreshMonthlyPnl(){
  if(!logPnlMonths.length)return;
  Promise.all(ETF_SYMS.map(function(s){return fetchMaxData(s).catch(function(){return null})})).then(function(list){
    try{
      var out=monthlyPnl({months:logPnlMonths,trades:trades,cashLog:cashLog,priceByMonth:buildPriceByMonth(list,ETF_SYMS,logPnlMonths)});
      var json=JSON.stringify(out);
      if(json===logPnlJson)return;
      logPnlJson=json;logPnl=out;renderLogHeatmap();
    }catch(e){logSwallowed("monthlyPnl",e)}
  },function(){});
}

/* ===== v370：资产曲线（仪表盘）=====
   数据复用「记录页热力图」那套 range=max 日线（fetchMaxData 是请求级缓存，**不新增请求**）；
   口径复用 charts.js 的 equitySeries —— 与月度收益、年度归因同一份实现，不自己再算一套。 */
var equityJson='',equityTimer=0;
/** 从第一笔交易/第一笔流水那个月，一直排到当月（有序月份数组）。 */
function equityMonths(){
  var start='';
  var take=function(date){var ym=String(date||'').slice(0,7);if(!/^\d{4}-\d{2}$/.test(ym))return;if(!start||ym<start)start=ym};
  trades.forEach(function(t){if(t)take(t.date)});
  cashLog.forEach(function(l){if(l)take(l.date)});
  if(!start)return [];
  var cur=marketDate().slice(0,7);
  if(start>cur)return [];
  var out=[],y=Number(start.slice(0,4)),m=Number(start.slice(5,7));
  for(var guard=0;guard<600;guard+=1){
    var ym=y+'-'+String(m).padStart(2,'0');
    out.push(ym);
    if(ym>=cur)break;
    m+=1;if(m>12){m=1;y+=1}
  }
  return out;
}
/* 去抖：updatePortfolio 一次交互里会被调好几次，等它安静下来再算一次。 */
function queueEquityCurve(){try{clearTimeout(equityTimer)}catch(e){logSwallowed("queueEquityCurve",e)}equityTimer=setTimeout(refreshEquityCurve,300)}
function convertEquitySeriesForCurrency(series){
  if(currencyCode()!=='CNY')return series;
  var points=series.points.map(function(point){
    if(point.gap)return point;
    var rate=fxRateForMonth(point.ym);
    if(!(rate>0))return Object.assign({},point,{value:0,netInvested:0,benchmark:null,gap:true});
    return Object.assign({},point,{value:point.value*rate,netInvested:point.netInvested*rate,benchmark:point.benchmark==null?null:point.benchmark*rate});
  });
  var usable=points.filter(function(point){return !point.gap});
  var first=usable.length?usable[0]:null,last=usable.length?usable[usable.length-1]:null,peak=null,trough=null;
  usable.forEach(function(point){if(!peak||point.value>peak.value)peak=point;if(!trough||point.value<trough.value)trough=point});
  return Object.assign({},series,{points:points,first:first,last:last,peak:peak,trough:trough,netInvested:last?last.netInvested:0,gain:first&&last?last.value-first.value:null,gainPct:first&&last&&first.value>0?(last.value-first.value)/first.value:null,ready:usable.length>=2});
}
var equityMode='amount',lastEquitySeries=null;
function renderEquityMeta(series){
  var el=document.getElementById('equityMeta'),rangeEl=document.getElementById('equityRange');
  if(rangeEl){
    if(equityMode==='return')rangeEl.textContent=series&&series.first?(series.first.ym+' 起'):'累计收益率';
    else rangeEl.textContent=series&&series.first?(series.first.ym+' 起'):'月末总资产';
  }
  if(!el)return;
  if(!series||!series.ready){el.innerHTML='';return}
  var diff=Number(series.gain)||0,cls=diff>=0?'pnl-pos':'pnl-neg',sign=diff>=0?'+':'';
  var pct=series.gainPct==null?'':'<b class="'+cls+'">('+sign+(series.gainPct*100).toFixed(1)+'%)</b>';
  var cmp=series.benchmarkComparison;
  var alphaPctHtml=(cmp&&cmp.available&&cmp.benchmark>0)?('<b class="'+(cmp.delta>=0?'pnl-pos':'pnl-neg')+'">('+(cmp.delta>=0?'+':'')+(cmp.delta/cmp.benchmark*100).toFixed(1)+'%)</b>'):'';
  var benchmarkHtml=cmp&&cmp.available?('<span class="eq-meta-cell"><small>VOO 基准</small><b>'+fmtCurrentFull(cmp.benchmark)+'</b></span><span class="eq-meta-cell"><small>相对 VOO</small><span class="eq-meta-vals"><b class="'+(cmp.delta>=0?'pnl-pos':'pnl-neg')+'">'+(cmp.delta>=0?'+':'-')+fmtCurrentFull(Math.abs(cmp.delta))+'</b>'+alphaPctHtml+'</span></span>'):'';
  el.innerHTML='<span class="eq-meta-cell"><small>当前</small><b>'+fmtCurrentFull(series.last.value)+'</b></span>'+
    '<span class="eq-meta-cell"><small>累计净入金</small><b>'+fmtCurrentFull(series.netInvested)+'</b></span>'+
    benchmarkHtml+
    '<span class="eq-meta-cell eq-meta-wide"><small>较首月</small><span class="eq-meta-vals"><b class="'+cls+'">'+sign+fmtCurrentFull(Math.abs(diff))+'</b>'+pct+'</span></span>';
}
function paintEquityChart(series){
  var chart=document.getElementById('equityChart');
  if(!chart||!series)return;
  var html=equityCurveHtml(series,equityMode);
  chart.innerHTML=html||emptyStateHTML({state:'empty',title:'还画不出曲线',hint:'需要至少 2 个月的有效行情数据'});
  if(html)bindEquityCurve(chart);
  renderEquityMeta(series);
}
(function bindEquityModeSeg(){
  var seg=document.getElementById('equityModeSeg');
  if(!seg)return;
  seg.addEventListener('click',function(e){
    var btn=e.target&&e.target.closest?e.target.closest('button[data-eq-mode]'):null;
    if(!btn)return;
    var next=btn.getAttribute('data-eq-mode')==='return'?'return':'amount';
    if(next===equityMode)return;
    equityMode=next;
    seg.querySelectorAll('button[data-eq-mode]').forEach(function(b){
      var on=b.getAttribute('data-eq-mode')===equityMode;
      b.classList.toggle('is-on',on);
      b.setAttribute('aria-selected',on?'true':'false');
    });
    if(lastEquitySeries)paintEquityChart(lastEquitySeries);
  });
})();
function refreshEquityCurve(){
  var chart=document.getElementById('equityChart');
  if(!chart)return;
  /* v444：人民币视图但汇率还没到位时不要画空图，先占位等换算 —— 否则会把"全 gap"的结果写进 equityJson。 */
  if(currencyCode()==='CNY'&&!(currencyRate()>0)){chart.innerHTML=emptyStateHTML({state:'loading',title:'正在换算…',hint:'读取 USD/CNY 汇率后重新绘制',compact:true});renderEquityMeta(null);return}
  var months=equityMonths();
  if(months.length<2){chart.innerHTML=emptyStateHTML({title:'还画不出曲线',hint:'记录第一笔交易后，这里会按月画出资产曲线'});renderEquityMeta(null);return}
  var hasChart=!!chart.querySelector('.eq-shell');
  if(!hasChart)chart.innerHTML=emptyStateHTML({state:'loading',title:'正在读取资产曲线',hint:'加载月度行情与持仓快照',compact:true});
  var eqSyms=ETF_SYMS.concat(['VOO']);
  Promise.all(eqSyms.map(function(s){return fetchMaxData(s).catch(function(){return null})})).then(function(list){
    try{
      if(list.slice(0,ETF_SYMS.length).every(function(item){return !item})){
        if(!hasChart){chart.innerHTML=emptyStateHTML({state:'error',title:'行情源暂不可用',hint:'资产曲线需要月度行情，恢复后会自动重试',compact:true});renderEquityMeta(null)}
        return;
      }
      var priceByMonth=buildPriceByMonth(list,eqSyms,months);
      var series=equitySeries({months:months,trades:trades,cashLog:cashLog,priceByMonth:priceByMonth});
      var benchmark=policyBenchmarkSeries({months:months,cashLog:cashLog,priceByMonth:priceByMonth,symbols:['VOO'],targets:{VOO:1}});
      series.benchmarkLabel='VOO 基准';
      series.points.forEach(function(point,index){var bp=benchmark.points[index];point.benchmark=bp&&!bp.gap?bp.value:null});
      series.benchmark=benchmark;
      series=convertEquitySeriesForCurrency(series);
      var benchmarkLast=series.points.slice().reverse().find(function(point){return !point.gap&&point.benchmark!=null});
      series.benchmarkComparison=benchmarkComparison(series,{last:benchmarkLast?{value:benchmarkLast.benchmark,ym:benchmarkLast.ym}:null});
      lastEquitySeries=series;
      var json=JSON.stringify([series.points,series.netInvested,series.ready,series.benchmarkComparison,equityMode]);
      if(json===equityJson)return;
      equityJson=json;
      paintEquityChart(series);
    }catch(e){logSwallowed("refreshEquityCurve",e)}
  },function(){
    if(!hasChart){chart.innerHTML=emptyStateHTML({state:'error',title:'行情源暂不可用',hint:'资产曲线加载失败，稍后会自动重试',compact:true});renderEquityMeta(null)}
  });
}

function renderLogHeatmap(){
  var container=document.getElementById('logHeatmap');if(!container)return;
  var dca=getEffectiveDCA(),pack=disciplineMonths({trades:trades,dca:dca,symbols:ETF_SYMS}),months=pack.months,streak=pack.streak;
  var sc=document.getElementById('streakCount');if(sc)sc.textContent=streak;
  /* 月度收益要算"月初资产" → 多带上列表首月的前一个月 */
  logPnlMonths=months.length?[prevYmOf(months[0].ym)].concat(months.map(function(m){return m.ym})):[];
  var htm='';
  months.forEach(function(mt){
    var icon=mt.icon;
    var pnl=logPnl?logPnl[mt.ym]:null;
    var title=mt.ym+' · 投了 '+fmt$(mt.totalV)+'/'+fmt$(dca);
    var pnlTxt='—',pnlDirCls=' is-blank';
    if(mt.isFuture){title+='（未来）';pnlTxt='—'}
    else if(pnl&&!pnl.blank){
      if(!pnl.computed){pnlTxt='—';title+=' · 组合收益 —（缺行情或没有月初资产）'}
      else{
        var a=Math.round(pnl.amount);
        var sgn=a>0?'+':(a<0?'−':'');
        /* 收益率的符号要用它自己的（不能复用金额的符号，否则负数会出现「−-2.1%」） */
        var rsgn=pnl.rate>0?'+':(pnl.rate<0?'−':'');
        var rate=(pnl.rate==null)?'':(' ('+rsgn+(Math.abs(pnl.rate)*100).toFixed(1)+'%)');
        pnlTxt=sgn+fmt$(Math.abs(a))+rate;
        pnlDirCls=a>0?' is-up':(a<0?' is-down':'');
        title+=' · 组合 '+sgn+fmt$(Math.abs(a))+(pnl.rate==null?'（收益率无意义：当月分母≤0）':'（'+rsgn+(Math.abs(pnl.rate)*100).toFixed(1)+'%）');
      }
    }
    var discTxt=mt.isFuture?'—':(mt.hasBuy?((icon?icon+' ':'')+'定投 '+fmt$(mt.totalV)):(mt.state==='is-current'?'本月待投':'未投'));
    htm+='<div class="discipline-month '+mt.state+'" title="'+title+'">'+
      '<div class="dm-top"><span class="dm-m">'+mt.label+'</span><span class="dm-disc">'+discTxt+'</span></div>'+
      '<div class="dm-bot"><span class="dm-lbl">月收益</span><span class="dm-pnl'+pnlDirCls+'">'+pnlTxt+'</span></div>'+
    '</div>';
  });
  container.innerHTML=htm;
  refreshMonthlyPnl();
}


function renderAnnualMatrix(){
  var grid=document.getElementById('annualMatrixGrid'),stats=document.getElementById('annualMatrixStats');
  if(!grid||!stats)return;

  var pack=annualMatrix({trades:trades,cashLog:cashLog,prices:livePrices,netCash:getNetCash(),targetGoal:state.targetGoal||2500000,symbols:ETF_SYMS,now:new Date()});
  if(pack.empty){grid.innerHTML=emptyStateHTML({title:'暂无纪律数据',hint:'记录第一笔买入后，这里会自动生成月度热力图'});stats.innerHTML='';return}
 var cells=pack.cells,totalInvested=pack.totalInvested,activeYears=pack.activeYears,totalAssets=pack.totalAssets,cagr=pack.cagr,targetGap=pack.targetGap,totalMktV=pack.totalMktV;
  var heatColor=heatColorFor;   /* v245：色阶来自 charts.js（别名保留，渲染处不改） */
  var fmtSh=function(n){return n===Math.floor(n)?n.toFixed(0):n.toFixed(1)};
  
  var htm='';
  cells.forEach(function(c){
    var h=heatColor(c.rate,c.hasData);
    var rateStr=c.hasData?c.rate.toFixed(1)+'%':'-';
    var holdStr=c.hasData?('<div class="ac-holds">'+ETF_SYMS.map(function(sym){return '<span class="ac-chip">'+sym+' '+fmtSh((c.holdings&&c.holdings[sym])||0)+'股</span>'}).join('')+'</div>'):'';
    var detail=c.hasData?('总买入 '+fmt$(c.dca)):'';
    htm+='<div class="annual-cell" style="background:'+h[0]+';color:'+h[1]+';border-color:'+h[3]+'"><span class="year" style="color:'+h[2]+'">'+c.ym+'</span><strong>'+rateStr+'</strong>'+holdStr+'<span class="ac-detail" style="color:'+h[2]+'">'+detail+'</span></div>';
  });
  grid.innerHTML=htm;

  var cc=totalAssets>=0?'var(--ok)':'var(--red)';
  stats.innerHTML='<div class="annual-stat"><span>累计总入金</span><strong>'+fmtFull(totalInvested)+'</strong></div><div class="annual-stat"><span>当前总资产</span><strong>'+fmtFull(totalAssets)+'</strong></div><div class="annual-stat"><span>长期 CAGR</span><strong style="color:'+cc+'">'+(cagr*100).toFixed(1)+'%</strong></div><div class="annual-stat"><span>目标差额</span><strong style="color:var(--orange)">'+fmtFull(targetGap)+'</strong></div><div class="annual-note">色深代表当年定投完成度</div>';
}


// ---- 数据页 ----


/* ===== 数据页 ===== */


function updateConsoleCashTotals(){var totals=dataPageTotals(trades,cashLog);var dc=document.getElementById('dataCashBal');if(dc)dc.textContent=fmtFull(getNetCash());var dd=document.getElementById('dataDep');if(dd)dd.textContent=fmtFull(totals.deposit);var dl=document.getElementById('dataSel');if(dl)dl.textContent=fmtFull(totals.sold);var db=document.getElementById('dataBuy');if(db)db.textContent=fmtFull(totals.bought)}
function updateDataPage(){updateConsoleCashTotals();updateTradeList();updatePnlSummary();renderCashLog()}


function updateTradeList(){var body=document.getElementById('tradeBody');if(!body)return;var tc=document.getElementById('tradeCount');if(tc)tc.textContent=trades.length?String(trades.length):'';var filter=document.getElementById('tradeFilterSym'),sym=filter?filter.value:'';body.innerHTML=buildTradeRows(selectTrades(trades,sym))}


var CORE_ETF_DESC={QQQM:'Invesco 纳指 100',VGT:'Vanguard 信息科技',SMH:'VanEck 半导体'};
function updatePnlSummary(){var el=document.getElementById('pnlSummary');if(!el)return;
  var rows=summaryRows(trades,livePrices,ETF_SYMS);
  var total=rows.reduce(function(s,r){return s+r.value},0);
  var headHtml=rows.length?'<div class="hold-table-head" aria-hidden="true"><span>标的</span><span>持仓 / 均价</span><span>现价 / 今日</span><span>持仓市值 / 占比</span><span>累计盈亏 / 收益率</span></div>':'';
  el.innerHTML=headHtml+(rows.map(function(r){
    var color=getAssetColor(r.sym),width=total>0?r.value/total*100:0;
    var q=watchQuotes&&watchQuotes[r.sym]?watchQuotes[r.sym]:null;
    var dayChg=q&&isFinite(Number(q.changePct))?Number(q.changePct):null;
    var dayCls=dayChg==null?'is-flat':(dayChg>=0?'is-up':'is-down');
    var dayTxt=dayChg==null?'—':((dayChg>=0?'+':'')+dayChg.toFixed(2)+'%');
    var pnlCls=r.pnl>=0?'positive':'negative';
    var pctCls=r.pct>=0?'positive':'negative';
    var desc=CORE_ETF_DESC[r.sym]||'核心 ETF';
    return '<button class="asset-row" onclick="switchTab(\'data\')">'+
      '<span class="asset-identity"><i style="background:'+color+'"></i><span><strong>'+r.sym+'</strong><small class="asset-mob-shares">'+r.shares.toFixed(2)+' 股</small><small class="asset-desk-name">'+desc+'</small></span></span>'+
      '<span class="asset-desk-col col-shares"><strong>'+r.shares.toFixed(2)+' 股</strong><small>均价 '+fmtQuote(r.avgCost)+'</small></span>'+
      '<span class="asset-desk-col col-price"><strong>'+(r.price>0?fmtQuote(r.price):'—')+'</strong><small class="desk-chg-pill '+dayCls+'">'+dayTxt+'</small></span>'+
      '<span class="asset-desk-col col-val"><strong>'+fmtFull(r.value)+'</strong><small>占 '+width.toFixed(1)+'%</small></span>'+
      '<span class="asset-allocation"><i style="width:'+width.toFixed(1)+'%;background:'+color+'"></i></span>'+
      '<span class="asset-result"><strong class="res-mob-val">'+fmtFull(r.value)+'</strong><strong class="res-desk-pnl '+pnlCls+'">'+fmtPnLFull(r.pnl)+'</strong><small class="'+pctCls+'">'+(r.pct>=0?'+':'')+r.pct.toFixed(2)+'%</small></span>'+
      '<b>›</b></button>';
  }).join('')||'<div class="asset-empty">暂无持仓，在操作台录入第一笔交易</div>');
  var ars=el.querySelectorAll('.asset-row');rows.forEach(function(r,i){var b=ars[i];if(!b)return;var share=total>0?r.value/total*100:0;var tgt=(state[LEG_STATE_KEY[r.sym]]||0)*100;var dev=share-tgt;b.setAttribute('data-share',share.toFixed(1));b.setAttribute('data-tgt','目标 '+tgt.toFixed(0)+'%');b.setAttribute('data-dev','偏离 '+(dev>=0?'+':'')+dev.toFixed(1)+'%');b.style.setProperty('--tgt',Math.max(0,Math.min(100,tgt)).toFixed(1)+'%')})}


// ---- 侧边栏小组件 ----


function updateDashboardWidgets(){


  // 偏离警报


  var holdings={},totalV=0;


  for(var i=0;i<trades.length;i++){var t=trades[i];holdings[t.symbol]=(holdings[t.symbol]||0)+t.shares}


  ETF_SYMS.forEach(function(s){var sh=Math.max(0,holdings[s]||0),v=sh*(livePrices[s]||0);totalV+=v});


  var target=legTargets(),hasHoldings=totalV>0;


  if(!hasHoldings){var rl0=document.getElementById('roadLabel');if(rl0)rl0.textContent='--';return}


  // 20年旅程


  var start=state.roadmapStart||'2025-01',sd=new Date(start+'-01'),ed=new Date(sd);ed.setFullYear(ed.getFullYear()+20);


  var now=new Date(),elapsed=(now-sd)/(ed-sd),pct=Math.min(100,Math.max(0,elapsed*100)),yrs=elapsed*20;


  var rl=document.getElementById('roadLabel'),rb=document.getElementById('roadBar'),rs2=document.getElementById('roadStart');


  if(rl)rl.textContent='第 '+yrs.toFixed(1)+' / 20 年 ('+pct.toFixed(1)+'%)';


  if(rb)rb.style.width=pct+'%';


  if(rs2)rs2.textContent=start;




  updatePlanAges();


  // 再平衡锁定


  updateRebalanceLock();


}


// ---- 规划页动态年龄 ----


/* ===== 提款规划 ===== */


function updatePlanAges(){


  var base=state.roadmapAge||27;


  var divs=[['planAge1',base,base+3],['planAge2',base+3,base+8],['planAge3',base+8,base+15],['planAge4',base+15,base+20],['planExit1',base+13,base+20],['planExit2',base+20],['planExit3',base+20,base+23],['planExit4',base+23,null]];


  divs.forEach(function(d){var el=document.getElementById(d[0]);if(!el)return;if(d[2]!=null)el.textContent=d[1]+'-'+d[2]+'岁';else if(d[1])el.textContent=d[1]+'岁+'})


}


// ---- 操作台 ----


function updateRebalanceLock(){


  var now=new Date(),m=now.getMonth()+1,d=now.getDate(),isDec31=(m===12&&d===31);


  var badge=document.getElementById('rebalLockBadge'),msg=document.getElementById('rebalLockMsg'),content=document.getElementById('rebalContent');


  if(!badge||!msg||!content)return;


  if(isDec31){badge.textContent='今日解锁';badge.style.background='var(--accent-l)';badge.style.color='var(--accent)';msg.style.display='none';content.style.opacity='1';content.style.pointerEvents='auto'}


  else{var next=new Date(now.getFullYear()+((m===12&&d>31)?1:0),11,31,23,59,59);if(next<=now){next=new Date(now.getFullYear()+1,11,31,23,59,59)}var days=Math.ceil((next-now)/86400000);badge.textContent='计划中';badge.style.background='var(--surface)';badge.style.color='var(--muted)';msg.style.display='block';msg.innerHTML='年度再平衡计划在 <strong>12月31日</strong> 执行<br><span style="font-size:11.5px;">距执行还有 <strong>'+days+'</strong> 天<span class="ui-sep" aria-hidden="true"></span>下面的建议现在就能预览</span>';msg.style.background='var(--surface)';content.style.opacity='1';content.style.pointerEvents='auto'}


}


function loadCash(){try{var s=readRaw(CB_KEY);var n=s?parseFloat(s):0;return isNaN(n)?0:n}catch(e){if(isQuotaError(e)){var b=document.getElementById('storageBanner');if(b)b.classList.add('show')};return 0}}function saveCash(){try{if(isNaN(cashBalance))cashBalance=0;LS.setItem(CB_KEY,cashBalance.toString());markDirty('cashBalance');doAutoBackup();autoPushDebounce()}catch(e){if(isQuotaError(e)){var b=document.getElementById('storageBanner');if(b)b.classList.add('show')}}}function loadCashLog(){try{var s=readRaw(CLOG_KEY);return normalizeCashLogs(s?JSON.parse(s):[])}catch(e){return[]}}function saveCashLog(){bumpUiRev();try{cashLog=normalizeCashLogs(cashLog);LS.setItem(CLOG_KEY,JSON.stringify(cashLog));markDirty('cashLog');doAutoBackup();autoPushDebounce()}catch(e){if(isQuotaError(e)){var b=document.getElementById('storageBanner');if(b)b.classList.add('show')}}}function renderCashLog(){var b=document.getElementById("cashLogBody");if(!b)return;var cc=document.getElementById('cashLogCount');if(cc)cc.textContent=cashLog.length?String(cashLog.length):'';var f=document.getElementById('cashFilter'),fv=f?f.value:'';var tot=cashTotals(cashLog),ci=document.getElementById('cashTotalIn');if(ci)ci.textContent=fmtFull(tot.totalIn);var co=document.getElementById('cashTotalOut');if(co)co.textContent=fmtFull(tot.totalOut);b.innerHTML=buildCashLogRows(selectCashLogs(cashLog,fv))}function refreshCashUI(){renderCashLog();updateHoldCash();updateSidebar();updateDataPage()}function loadTrades(){try{var s=readRaw(TRADE_KEY);return normalizeTrades(s?JSON.parse(s):[])}catch(e){return[]}}


function saveTrades(){bumpUiRev();try{trades=normalizeTrades(trades);LS.setItem(TRADE_KEY,JSON.stringify(trades));markDirty('trades');doAutoBackup();autoPushDebounce();scheduleDailyPnl()}catch(e){if(isQuotaError(e))alert('存储空间不足，请导出数据后清理旧记录')}}














function initTradeIds(){var max=0;for(var i=0;i<trades.length;i++){if(trades[i].id>max)max=trades[i].id}tradeIdCounter=max+1}





/* ===== 主题 & UI ===== */


function refreshVisualPalette(){if(typeof updatePortfolio==='function')updatePortfolio();if(typeof updateSidebar==='function')updateSidebar()}
configureSettingsView({refreshVisualPalette:refreshVisualPalette,onDrawerOpen:function(){if(_sidebarDirty)updateSidebar(true)}});
bindShellControls();







// Sidebar toggle







// Mobile settings drawer






// ---- TABS ----


document.querySelectorAll('.tab-btn').forEach(function(b){b.addEventListener('click',function(){switchTab(b.dataset.tab)})});





/* v312：观察列表卡头的刷新按钮（原来刷新藏在「…」菜单里，不好找） */document.getElementById('btnWatchRefresh').addEventListener('click',function(){var btn=this;btn.style.opacity='.4';btn.style.pointerEvents='none';var rowsBox=document.getElementById('watchRows');/* v312：刷新期间把列表压暗，给出正在进行的反馈 */if(rowsBox){rowsBox.style.transition='opacity .18s var(--ease-out)';rowsBox.style.opacity='.45'}var done=function(){btn.style.opacity='1';btn.style.pointerEvents='auto';if(rowsBox)rowsBox.style.opacity='1'};try{watchFetchedAt=0}catch(e){logSwallowed('btnWatchRefresh',e)}Promise.resolve(fetchMarketData()).then(function(){return refreshPrices()}).then(function(){done()},function(){done()});});
document.getElementById('hmRefresh').addEventListener('click',function(){var btn=this;btn.style.opacity='.4';btn.style.pointerEvents='none';var priceBox=document.getElementById('hmPricesCompact');/* v312：恢复刷新中的可见反馈 —— 行情区先变骨架微光，取完再回填 */if(priceBox){priceBox.setAttribute('aria-busy','true');priceBox.innerHTML='<div class="ds-skeleton" aria-hidden="true"><i></i><i></i><i></i></div>'}var done=function(){btn.style.opacity='1';btn.style.pointerEvents='auto';/* 兜底：万一取数失败也要把行情区画回来，别把骨架留在那儿 */try{refreshPrices()}catch(e){logSwallowed('hmRefresh',e)}};try{watchFetchedAt=0}catch(e){logSwallowed('hmRefresh',e)}Promise.resolve(fetchMarketData()).then(function(){return refreshPrices()}).then(function(){done()},function(){done()});});


document.getElementById('hmManualSet').addEventListener('click',function(){var sym=document.getElementById('hmManualSym').value.toUpperCase().trim();var price=parseFloat(document.getElementById('hmManualPrice').value);if(!sym)return formError('请输入标的代码','hmManualSym');if(!ETF_SYMS.includes(sym))return formError('仅支持 '+ETF_SYMS.join('/'),'hmManualSym');if(!price||price<=0)return formError('请输入有效的价格','hmManualPrice');var manualData={price:price,source:'manual',time:Date.now()};livePrices[sym]=price;liveQuoteData[sym]=manualData;liveSources[sym]='手动';cachePrice(sym,manualData);document.getElementById('hmManualSym').value='';document.getElementById('hmManualPrice').value='';updatePortfolio();updateSidebar();updateSidebarPrices();showToast(sym+' 价格已设为 $'+price.toFixed(2))});





document.getElementById('btnAddTrade').addEventListener('click',function(){


  var sym=document.getElementById('tfAsset').value,date=document.getElementById('tfDate').value||marketDate();


  var type=document.getElementById('tfType').value,shares=parseFloat(document.getElementById('tfShares').value),price=parseFloat(document.getElementById('tfPrice').value);


  if(!shares||shares<=0)return formError('请输入有效的股数','tfShares');if(!price||price<=0)return formError('请输入有效的价格','tfPrice');

  if(editingTradeId!=null){
    var edRes=applyTradeEdit(trades,editingTradeId,{symbol:sym,date:date,type:type,shares:shares,price:price},cashBalance);
    if(!edRes.ok){showToast(edRes.error||'修改失败','err');return}
    trades=edRes.trades;saveTrades();updatePortfolio();updateDCA();updateDataPage();updateSidebar();
    addActivity('修改交易 '+sym+' '+(type==='sell'?'卖出':'买入')+' '+shares.toFixed(2)+'股 @ $'+price.toFixed(2)+' · '+date);
    haptic('success');showToast('已更新交易记录','ok');
    closeTradeSheet();return;
  }

  if(type==='buy'){var avail=getNetCash();var cost=shares*price;if(cost>avail){showToast('现金不足：需要 '+fmtFull(cost)+'，可用 '+fmtFull(avail)+' · 已跳到「现金管理」，入金后再录这笔','err');try{qaDeposit(true)}catch(e){logSwallowed("btnAddTrade",e)}return}}if(type==='sell'){var held=0;trades.forEach(function(t){if(t.symbol===sym)held+=t.shares});if(shares>held){showToast('持仓不足！\n持有：'+held.toFixed(2)+'股\n卖出：'+shares.toFixed(2)+'股','err');return}}


  var qty=type==='sell'?-shares:shares;
  /* 先弹确认，确认后再落库（避免误录直接进同步流程） */
  pendingTrade={id:tradeIdCounter, symbol:sym, date:date, time:marketClock(), shares:qty, price:price, type:type};
  openTradeConfirm(pendingTrade, shares, price, type, sym);


});





document.getElementById('btnExport').addEventListener('click',function(){var url=location.origin+location.pathname;navigator.clipboard.writeText(url).then(function(){var b=document.getElementById('btnExport');if(b){b.classList.add('is-copied');setTimeout(function(){b.classList.remove('is-copied')},1500)}if(typeof showToast==='function')showToast('分享链接已复制','ok')}).catch(function(){alert(url)})});





function recordBackupTime(timestamp){var ts=Number(timestamp)||Date.now();LS.setItem('lastBackupTime',String(ts));var el=document.getElementById('lastBackupTime');if(el)el.textContent='上次备份 '+new Date(ts).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});renderSyncHealth()}
document.getElementById('btnExportData').addEventListener('click',function(){showBusyToast('正在生成完整备份');setTimeout(function(){var data=createBackupData(),blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='wealth-complete-'+localDate()+'.json';a.click();setTimeout(function(){URL.revokeObjectURL(a.href)},5000);recordBackupTime(Date.now());showToast('完整备份已导出 · '+data.trades.length+' 笔交易','ok')},80)});


function importBackupData(data){
  var plan=planBackupImport(data,{appDataVersion:APP_DATA_VERSION,etfSymbols:ETF_SYMS,current:{trades:trades,cashLog:cashLog,activitiesRaw:JSON.parse(readRaw(ACTIVITY_KEY)||'[]'),watchlist:watchList}});
  if(!plan.ok)throw new Error(plan.error);
  if(!confirm('准备恢复以下数据：\n\n'+plan.summary+'\n\n现有对应数据将被覆盖，是否继续？'))return false;
  var next=plan.next,has=plan.has;
  if(has.state){state=normalizeState(data.state);LS.setItem(LSKEY,JSON.stringify(state));markDirty('state')}
  if(has.trades){trades=next.trades;LS.setItem(TRADE_KEY,JSON.stringify(trades));markDirty('trades')}
  if(has.cashBalance){cashBalance=safeNum(Number(data.cashBalance));LS.setItem(CB_KEY,String(cashBalance));markDirty('cashBalance')}
  if(has.cashLog){cashLog=next.cashLog;LS.setItem(CLOG_KEY,JSON.stringify(cashLog));markDirty('cashLog')}
  if(has.activities){LS.setItem(ACTIVITY_KEY,JSON.stringify(next.activities));markDirty('activities')}
  if(plan.exitValue!==undefined){LS.setItem('exit_portfolio',cleanText(plan.exitValue,120));markDirty('exit_portfolio')}
  if(has.watchlist){watchList=next.watchlist;LS.setItem(WATCH_KEY,JSON.stringify(watchList));markDirty('watchlist');try{renderWatch();renderWatchManage()}catch(e){logSwallowed("importBackupData",e)}}
  if(has.prices)LS.setItem(PRICE_KEY,JSON.stringify(plan.prices));
  if(has.theme)LS.setItem(LSKEY+'_theme',data.theme);
  if(has.accent)LS.setItem(LSKEY+'_accent',data.accent);
  autoPushDebounce();return true
}
document.getElementById('fileImport').addEventListener('change',function(){var input=this,file=input.files[0];if(!file)return;if(file.size>5*1024*1024){showToast('备份文件过大，已取消导入','err');input.value='';return}var reader=new FileReader();reader.onload=function(){try{var data=JSON.parse(reader.result);if(importBackupData(data)){showToast('备份恢复成功，正在刷新','ok');setTimeout(function(){location.reload()},700)}}catch(e){showToast('导入失败：'+e.message,'err')}finally{input.value=''}};reader.readAsText(file)});


document.getElementById('csvImport').addEventListener('change',function(){var file=this.files[0];if(file)doCSVImport(file);this.value=''});














// Global event delegation


document.body.addEventListener('click',function(e){var b=e.target.closest('.trade-del');if(!b)return;var hid=b.dataset.hold;if(hid){var holdCnt=trades.filter(function(t){return t.symbol===hid}).length;showApproval({title:'清仓 '+hid,message:'将删除 '+hid+' 的全部 '+holdCnt+' 条交易记录。删除后可点击底部提示条撤销。',confirmText:'清仓 '+holdCnt+' 条',onConfirm:function(){var oldT=trades.slice();trades=trades.filter(function(t){return t.symbol!==hid});saveTrades();updatePortfolio();showToast('已清仓 '+hid,'ok',function(){trades=oldT;saveTrades();updatePortfolio();showToast('已恢复 '+hid)})}});return}var tid=parseInt(b.dataset.id);if(tid){var rmed=trades.find(function(t){return t.id===tid});if(!rmed)return;trades=trades.filter(function(t){return t.id!==tid});saveTrades();updatePortfolio();showToast(rmed.symbol+' 交易已删除','ok',function(){trades.push(rmed);trades.sort(function(a,b){return a.date.localeCompare(b.date)});saveTrades();updatePortfolio()});return}var cid=parseInt(b.dataset.clog);if(cid){var rmedLog=cashLog.find(function(l){return l.id===cid});if(!rmedLog)return;cashLog=cashLog.filter(function(l){return l.id!==cid});cashBalance-=cashSigned(rmedLog);saveCashLog();saveCash();refreshCashUI();showToast(rmedLog.type+' 流水已删除','ok',function(){cashLog.push(rmedLog);cashLog.sort(function(a,b){return a.date.localeCompare(b.date)});cashBalance+=cashSigned(rmedLog);saveCashLog();saveCash();refreshCashUI()})}var aid=parseInt(b.dataset.act);if(aid){/* 操作日志的单条删除：以前只渲染了 data-act，没有任何监听器 → 按钮点不动 */var acts=[];try{acts=JSON.parse(readRaw(ACTIVITY_KEY)||'[]')}catch(e){logSwallowed("loadTheme",e)}var rmedAct=acts.filter(function(x){return Number(x.id)===aid})[0];if(!rmedAct)return;var keptAct=acts.filter(function(x){return Number(x.id)!==aid});LS.setItem(ACTIVITY_KEY,JSON.stringify(keptAct));markDirty('activities');renderActivity();autoPushDebounce();showToast('已删除这条操作日志','ok',function(){LS.setItem(ACTIVITY_KEY,JSON.stringify(acts));markDirty('activities');renderActivity();autoPushDebounce();showToast('已恢复操作日志')})}});





runMigrations(reportError);
  cashBalance=loadCash();cashLog=loadCashLog();function initPortfolio(){initTradeIds();var cached=readPriceCache();for(var sym in cached){livePrices[sym]=cached[sym].price||cached[sym];liveQuoteData[sym]=cached[sym];liveSources[sym]=cached[sym].source==='tencent'?'腾讯':cached[sym].source||'缓存';if(cached[sym].change!=null)liveChanges[sym]=cached[sym].change}updatePortfolio();refreshPrices();refreshUsdCny();setInterval(autoRefreshQuotes,300000);setInterval(refreshUsdCny,30*60*1000)}





function updateWithdrawal(){var out=computeWithdrawal({portfolio:parseInt(document.getElementById('rWdPortfolio').value),ratePct:parseFloat(document.getElementById('rWdRate').value),returnPct:parseFloat(document.getElementById('rWdReturn').value),inflPct:parseFloat(document.getElementById('rWdInfl').value)});document.getElementById('wdAnnual').textContent=fmt$(out.annual);document.getElementById('wdMonthly').textContent=fmt$(out.monthly);document.getElementById('wdDeplete').textContent=out.depletionYears===null?'永续':out.depletionYears+' 年';document.getElementById('wdPerpetual').textContent=out.realReturn>0?fmtPct(out.realReturn):'不可'}


['rWdPortfolio','rWdRate','rWdReturn','rWdInfl'].forEach(function(id){var e=document.getElementById(id);if(!e)return;e.addEventListener('input',function(){var v=document.getElementById('v'+id.slice(1));if(v)v.textContent=id.indexOf('Portfolio')>=0?fmt$(parseInt(e.value)):(parseFloat(e.value).toFixed(1)+'%');updateWithdrawal()})});







var autoBackup=false;function doAutoBackup(){if(!autoBackup)return;var data=createBackupData(),blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='wealth-auto-complete-'+localDate()+'.json';a.click();setTimeout(function(){URL.revokeObjectURL(a.href)},5000);recordBackupTime(Date.now())}





function setAnalysisView(view){var panel=document.getElementById('tab-analysis');if(!panel)return;var v=(view==='alloc'||view==='exposure')?view:'trend';panel.dataset.aview=v;var btns=panel.querySelectorAll('[data-aview-btn]');for(var i=0;i<btns.length;i++){var on=btns[i].dataset.aviewBtn===v;if(on){btns[i].classList.add('is-on')}else{btns[i].classList.remove('is-on')}btns[i].setAttribute('aria-selected',on?'true':'false')}if(v==='alloc'){try{window.__renderContrib&&window.__renderContrib()}catch(e){logSwallowed('setAnalysisView:contrib',e)}try{scheduleDailyPnl(160)}catch(e){logSwallowed('setAnalysisView',e)}}if(window.navigator&&navigator.vibrate)navigator.vibrate(6)}
var _tabWorkRaf=0;
var _tabWorkTimer=0;
var _uiRev=1;
var _tabRev={};
var _analysisLoadedAt=0;
function bumpUiRev(){_uiRev+=1;}
function flushLogSubtab(){
  if(_tabRev.log===_uiRev)return;
  _tabRev.log=_uiRev;
  renderActivity();
  renderLogHeatmap();
  renderAnnualMatrix();
}
function switchTab(tab){var recordTarget=(tab==='log'||tab==='logs')?'log':null;if(recordTarget)tab='data';var prevTab=document.body.dataset.activeTab;if(!recordTarget&&prevTab===tab){if(window.scrollY>20){window.scrollTo({top:0,behavior:'smooth'})}return}if(window.navigator&&navigator.vibrate)navigator.vibrate(6);document.body.dataset.activeTab=tab;var msb=document.getElementById('mobStatusBar');if(msb)msb.classList.toggle('is-compact',tab!=='holding');var titleMap={holding:'My Portfolio',console:'操作台',analysis:'分析',data:'记录',log:'记录'},desktopTitleMap={holding:'投资仪表盘',console:'操作台',analysis:'投资分析',data:'记录',log:'记录'};var mt=document.getElementById('msPageTitle');if(mt)mt.textContent=titleMap[tab]||'My Portfolio';var dt=document.getElementById('desktopPageTitle');if(dt)dt.textContent=desktopTitleMap[tab]||'投资仪表盘';

  document.querySelectorAll('.tab-btn').forEach(function(x){x.classList.remove('active')});
  document.querySelectorAll('.tab-panel').forEach(function(x){x.classList.remove('active')});
  var tb=document.querySelector('.tab-btn[data-tab="'+tab+'"]');
  if(tb)tb.classList.add('active');
  document.querySelectorAll('#desktopSideNav .sb-nav-item[data-side-tab]').forEach(function(x){x.classList.toggle('active',x.getAttribute('data-side-tab')===tab)});
  var panel=document.getElementById('tab-'+tab);
  if(panel)panel.classList.add('active');

  document.querySelectorAll('.bb-btn').forEach(function(b){b.classList.remove('active');b.removeAttribute('aria-current')});
  var bba=document.getElementById(tab==='holding'?'bbHoldings':tab==='holdings'?'bbHoldings':'bb'+tab.charAt(0).toUpperCase()+tab.slice(1));
  if(bba){bba.classList.add('active');bba.setAttribute('aria-current','page');if(typeof window.__syncLiquidTabThumb==='function')window.__syncLiquidTabThumb(bba)}

  if(tab==='data'&&recordTarget&&recordSegmentControl)recordSegmentControl.select(recordTarget);
  if(window.innerWidth<=800&&window.scrollY>0){window.scrollTo({top:0,behavior:'auto'})}
  if(document.body.classList.contains('drawer-open'))setMobileSettings(false);
  try{var ae=document.activeElement;if(ae&&/^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName))ae.blur()}catch(e){logSwallowed("switchTab",e)}

  if(tab==='analysis')scheduleDailyPnl(400);
  if(_tabWorkRaf){cancelAnimationFrame(_tabWorkRaf);_tabWorkRaf=0}
  if(_tabWorkTimer){clearTimeout(_tabWorkTimer);_tabWorkTimer=0}
  _tabWorkRaf=requestAnimationFrame(function(){
    _tabWorkRaf=0;
    var deferMs=window.innerWidth<=800?120:0;
    _tabWorkTimer=setTimeout(function(){
      _tabWorkTimer=0;
      if(document.body.dataset.activeTab!==tab)return;
      if((tab==='holdings'||tab==='holding')&&_tabRev.holding!==_uiRev){
        updatePortfolio();
      }
      if(tab==='analysis'){
        var stale=Date.now()-_analysisLoadedAt>5*60*1000;
        var aview=(document.getElementById('tab-analysis')||{}).dataset?.aview||'trend';
        if(_tabRev.analysis!==_uiRev||stale){
          _tabRev.analysis=_uiRev;
          _analysisLoadedAt=Date.now();
          refreshMarket(false);
          refreshMarketTrend(false);
          if(aview==='alloc'){try{window.__renderContrib&&window.__renderContrib()}catch(e){logSwallowed('renderContrib',e)}}
        }
      }
      if(tab==='data'){
        var logPanel=document.getElementById('recordPanelLog');
        var onLog=!!(logPanel&&!logPanel.hidden);
        if(onLog){
          flushLogSubtab();
        }else if(_tabRev.data!==_uiRev){
          _tabRev.data=_uiRev;
          updateDataPage();
        }
      }
      if(tab==='console'&&_tabRev.console!==_uiRev){
        _tabRev.console=_uiRev;
        updateConsoleCashTotals();
        if(typeof refreshTradeAffordability==='function')refreshTradeAffordability();
      }
    },deferMs);
  });
}







function updateMobStatusBar(){
  var bar=document.getElementById('mobStatusBar');if(!bar)return;
  var bals={};trades.forEach(function(t){bals[t.symbol]=(bals[t.symbol]||0)+t.shares});var totalV=0;var mobRows=ETF_SYMS.map(function(sym){var sh=Math.max(0,bals[sym]||0);totalV+=sh*(livePrices[sym]||0);return{sym:sym,shares:sh,priced:!!livePrices[sym]}});var mobDaily=dailyChange(mobRows,buildDailyQuotes(),trades,marketDate()),daily=mobDaily.change;var nc=getNetCash();
  var vm=document.getElementById('msTotal');if(vm)animateVal(vm,totalV+nc);
  /* v320：桌面卡的「总资产 / 现金占比」交给视图层写（本函数是手机状态栏，不该管桌面 DOM）。
     这里只负责在现金变化后触发一次 —— 口径与文案都在 portfolio-view.js 里，只有一份。 */
  renderCashTotals(document,totalV+nc,nc);
  var mc=document.getElementById('msCash');if(mc)mc.textContent=fmtFull(nc);var mhv=document.getElementById('msHoldVal');if(mhv)mhv.textContent=fmtFull(totalV);
  var mp=document.getElementById('msPnl'),srcPnl=document.getElementById('hmPnL');if(mp&&srcPnl){mp.textContent=srcPnl.textContent;mp.classList.toggle('pnl-neg',srcPnl.textContent.indexOf('-')===0);mp.classList.toggle('pnl-pos',srcPnl.textContent.indexOf('-')!==0)}
  /* v394：手机汇总条的累计收益率。只读 portfolioTotals 的结果（不在这里重算一遍）；
     金额与 % 都来自同一次计算，所以两处永远同口径。 */
  var mpct=document.getElementById('msPnlPct');
  if(mpct){
    var mpctVal=lastPortfolioTotals&&lastPortfolioTotals.total!=null?lastPortfolioTotals.pct:null;
    if(mpctVal!=null){mpct.textContent=(mpctVal>=0?'+':'')+(mpctVal*100).toFixed(1)+'%';mpct.className='ms-pnl-pct '+(mpctVal>=0?'pnl-pos':'pnl-neg');}
    else{mpct.textContent='—';mpct.className='ms-pnl-pct';}
  }
  var md=document.getElementById('msDaily'),dailyPct=mobDaily.pct,dailyText='今日 '+(daily>=0?'+':'-')+fmtFull(Math.abs(daily))+(dailyPct==null?'':(' ('+(dailyPct>=0?'+':'')+dailyPct.toFixed(2)+'%)'));if(md){md.textContent=dailyText;md.classList.toggle('negative',daily<0);md.classList.toggle('pnl-pos',daily>0)}var sd=document.getElementById('sbToday');if(sd){sd.textContent=dailyText;sd.style.color=daily<0?'var(--red)':'var(--accent)'}
  var pp=document.getElementById('msPrices');if(pp){pp.innerHTML=ETF_SYMS.map(function(sym){var p=livePrices[sym],ch=liveChanges[sym],chHtml='',chCls='';if(ch!=null){var prev=p-ch,pct=prev>0?ch/prev*100:0;chCls=ch>=0?'ms-pos':'ms-neg';chHtml=' <span class="'+chCls+'">'+(ch>=0?'+':'')+pct.toFixed(1)+'%</span>'}return '<span class="ms-pill" data-sym="'+sym+'" data-price="'+(p||0)+'"><strong>'+sym+'</strong> '+(p?fmtQuote(p):'--')+chHtml+'</span>'}).join('')}
}







/* ===== 交易操作 ===== */


function fmtImpactPct(value){return (Number(value)||0).toFixed(1)+'%'}
function tradeImpactBarHtml(label,items){
  return '<div class="ti-bar-row"><small>'+label+'</small><div class="ti-stack" role="img" aria-label="'+label+'资产配比">'+
    items.map(function(item){return '<i style="width:'+Math.max(0,Math.min(100,item.pct)).toFixed(2)+'%;background:'+item.color+'" title="'+item.sym+' '+fmtImpactPct(item.pct)+'"></i>'}).join('')+
  '</div></div>';
}
function renderTradeImpact(p){
  var el=document.getElementById('tradeImpact');if(!el)return;
  if(!p||!p.ready){el.innerHTML='<div class="ti-empty">输入数量和价格后显示交易影响</div>';return}
  var items=p.rows.map(function(row){return {sym:row.sym,pct:row.beforePct,color:getAssetColor(row.sym)}});
  var after=p.rows.map(function(row){return {sym:row.sym,pct:row.afterPct,color:getAssetColor(row.sym)}});
  var rows=p.rows.map(function(row){
    return '<div class="ti-weight-row"><i style="background:'+getAssetColor(row.sym)+'"></i><strong>'+row.sym+'</strong>'+
      '<span>'+fmtImpactPct(row.beforePct)+' → '+fmtImpactPct(row.afterPct)+'</span></div>';
  }).join('');
  rows+='<div class="ti-weight-row is-cash"><i></i><strong>现金</strong><span>'+fmtFull(p.cashBefore)+' → '+fmtFull(p.cashAfter)+'</span></div>';
  var note;
  if(!p.hasTrade)note='输入数量和价格后显示交易后配比';
  else if(p.type==='buy')note=p.cashAfter<0?('现金不足 · 缺少 '+fmtFull(Math.abs(p.cashAfter))+' · 预计支出 '+fmtFull(p.amount)):('预计支出 '+fmtFull(p.amount)+' · 剩余现金 '+fmtFull(p.cashAfter));
  else note='预计回收 '+fmtFull(p.amount)+' · 剩余 '+p.remainingShares.toFixed(2)+' 股';
  if(p.missingPrices&&p.missingPrices.length)note+=' · 等待 '+p.missingPrices.join('/')+' 实时价';
  el.innerHTML='<div class="ti-head"><span>交易影响</span><strong class="'+(p.hasTrade&&p.cashAfter<0?'is-bad':'')+'">'+note+'</strong></div>'+
    '<div class="ti-bars">'+tradeImpactBarHtml('交易前',items)+tradeImpactBarHtml('交易后',after)+'</div>'+
    '<div class="ti-target-note">资产占比按持仓市值计算 · 现金仅显示金额</div>'+
    '<div class="ti-weights">'+rows+'</div>';
}
function updateTradeEstimate(){
  var assetEl=document.getElementById('tfAsset'),priceEl=document.getElementById('tfPrice'),shares=parseFloat(document.getElementById('tfShares').value),price=priceEl?parseFloat(priceEl.value):NaN,out=document.getElementById('tfEstimated');
  var reference=assetEl?(Number(livePrices[assetEl.value])||0):0;
  if(assetEl&&priceEl){priceEl.placeholder=reference>0?('参考价 $'+reference.toFixed(2)):'输入成交价'}
  var fillPriceBtn=document.getElementById('btnFillLivePrice');
  if(fillPriceBtn){fillPriceBtn.hidden=!(reference>0)}
  var fillDcaBtn=document.getElementById('btnFillDcaShares');
  if(fillDcaBtn&&assetEl){
    var typeVal=(document.getElementById('tfType')||{}).value||'buy';
    var legAmt=getEffectiveDCA()*((legTargets()||{})[assetEl.value]||0);
    var showDca=typeVal==='buy'&&reference>0&&legAmt>0;
    fillDcaBtn.hidden=!showDca;
    if(showDca)fillDcaBtn.textContent='定投 '+fmt$(legAmt);
  }
  if(out)out.textContent=shares>0&&price>0?fmtFull(shares*price):'$0.00';
  var baseTrades=trades,baseCash=getNetCash();
  if(editingTradeId!=null){
    baseTrades=trades.filter(function(t){return String(t&&t.id)!==String(editingTradeId)});
    var ts=0,tb=0;
    baseTrades.forEach(function(t){var a=Math.abs(t.shares)*t.price;if(t.shares<0)ts+=a;else tb+=a});
    baseCash=cashBalance+ts-tb;
  }
  try{renderTradeImpact(tradeImpact({symbols:ETF_SYMS,trades:baseTrades,cash:baseCash,prices:livePrices,type:document.getElementById('tfType').value,symbol:document.getElementById('tfAsset').value,shares:shares,price:price}))}catch(e){logSwallowed('tradeImpact',e)}
}
function syncTradeControls(){
  var type=document.getElementById('tfType'),asset=document.getElementById('tfAsset');
  if(!type||!asset)return;
  document.querySelectorAll('.segment').forEach(function(btn){
    var active=btn.dataset.tradeType===type.value;
    btn.classList.toggle('active',active);
    btn.setAttribute('aria-selected',active?'true':'false');
  });
  /* 只扫「交易标的」那一组，避免把其它同结构的控件误清掉。 */
  document.querySelectorAll('.asset-chips .asset-chip').forEach(function(btn){
    btn.classList.toggle('active',btn.dataset.asset===asset.value);
  });
  updateTradeEstimate();
}
function initConsoleEntryControls(){
  var type=document.getElementById('tfType'),asset=document.getElementById('tfAsset'),shares=document.getElementById('tfShares'),price=document.getElementById('tfPrice');
  if(!type||!asset)return;
  document.querySelectorAll('.segment').forEach(function(btn){
    btn.addEventListener('click',function(){type.value=btn.dataset.tradeType;syncTradeControls()});
  });
  /* 只同步交易标的控件，不在这里覆盖其它数据。 */
  document.querySelectorAll('.asset-chips .asset-chip').forEach(function(btn){
    btn.addEventListener('click',function(){asset.value=btn.dataset.asset;syncTradeControls()});
  });
  type.addEventListener('change',syncTradeControls);
  asset.addEventListener('change',syncTradeControls);
  if(shares)shares.addEventListener('input',updateTradeEstimate);
  if(price)price.addEventListener('input',updateTradeEstimate);
  var fillPriceBtn=document.getElementById('btnFillLivePrice');
  if(fillPriceBtn)fillPriceBtn.addEventListener('click',function(){
    var ref=Number(livePrices[asset.value])||0;
    if(ref>0&&price){price.value=ref.toFixed(2);updateTradeEstimate();try{haptic('light')}catch(e){logSwallowed('fillLivePrice',e)}}
  });
  var fillDcaBtn=document.getElementById('btnFillDcaShares');
  if(fillDcaBtn)fillDcaBtn.addEventListener('click',function(){
    var ref=Number(livePrices[asset.value])||0;
    var useP=parseFloat(price&&price.value)||ref;
    var legAmt=getEffectiveDCA()*((legTargets()||{})[asset.value]||0);
    if(useP>0&&legAmt>0&&shares){
      if(price&&!(parseFloat(price.value)>0)&&ref>0)price.value=ref.toFixed(2);
      shares.value=(legAmt/useP).toFixed(2);
      updateTradeEstimate();
      try{haptic('light')}catch(e){logSwallowed('fillDcaShares',e)}
    }
  });
  syncTradeControls();
  updateTradeEstimate();
}
var _ptrEl=document.getElementById("pullHint");if(_ptrEl)_ptrEl.style.display="none";/* 顶部状态栏不再响应点击刷新，避免误触；刷新入口在操作台的刷新按钮 */





function initAll(){

  var initialTradeDate=document.getElementById('tfDate');if(initialTradeDate&&!initialTradeDate.value)initialTradeDate.value=marketDate();initConsoleEntryControls();
  initTableSearch();
  recordSegmentControl=bindRecordSegments(document,{
    read:function(){return readRaw(KEYS.recordsSegment)},
    onChange:function(segment){
      try{LS.setItem(KEYS.recordsSegment,segment)}catch(e){logSwallowed('recordSegment',e)}
      if(segment==='log'){
        flushLogSubtab();
      }else if(_tabRev.data!==_uiRev){
        _tabRev.data=_uiRev;
        updateDataPage();
      }
    }
  });


  document.getElementById('msPrices')?.addEventListener('click',function(e){


    var p=e.target.closest('.ms-pill');if(!p)return;


    var s=p.dataset.sym,pr=parseFloat(p.dataset.price);


    document.getElementById('tfAsset').value=s;


    document.getElementById('tfPrice').value=pr.toFixed(2);


    document.getElementById('tfDate').value=marketDate();


    document.getElementById('tfShares').focus();


    var tb=document.querySelector('.tab-btn[data-tab="holding"]');if(tb)tb.click();syncTradeControls();updateTradeEstimate();


  });


  autoBackup=readRaw('autoBackup')==='1';var cb=document.getElementById('cbAutoBackup');if(cb){cb.checked=autoBackup;cb.addEventListener('change',function(){autoBackup=this.checked;LS.setItem('autoBackup',autoBackup?'1':'0')})}var lbt=readRaw('lastBackupTime');if(lbt){var d2=new Date(parseInt(lbt));document.getElementById('lastBackupTime').textContent='上次备份 '+d2.toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})}bindAlertBadgeToggle();


  /* v256：【品牌徽标两版对比】?brand=mono 用单色剪影，默认用品牌原色（见 main.css 的 .sym-badge 一段） */
  try{document.documentElement.dataset.brand=/[?&]brand=mono/.test(location.search)?'mono':'color'}catch(e){logSwallowed("initBrandStyle",e)}
  try{loadAccent();loadTheme();


  state=loadState();state.displayCurrency='USD';loadFxCache();configureCurrency('USD',0);trades=loadTrades();initTradeIds();


  var dcaInput=document.getElementById('monthlyDCAInput');if(dcaInput){dcaInput.value=(state.monthlyDCA===undefined||state.monthlyDCA===null)?2000:state.monthlyDCA;dcaInput.addEventListener('change',function(){var v=parseInt(dcaInput.value)||0;v=Math.max(0,Math.min(50000,v));dcaInput.value=v;state.monthlyDCA=v;saveState();updateDCA()})}
  document.querySelectorAll('#currencySwitch [data-currency]').forEach(function(btn){btn.addEventListener('click',function(){setDisplayCurrency(btn.getAttribute('data-currency'))})});renderCurrencyInfo();


  var rsY=document.getElementById('roadmapStartYear'),rsM=document.getElementById('roadmapStartMonth');if(rsY&&rsM){var rs=String(state.roadmapStart||'2025-01'),ry=Number(rs.slice(0,4))||2025,rm=Number(rs.slice(5,7))||1,nowY=new Date().getFullYear(),optY='';for(var yy=2020;yy<=nowY+20;yy++)optY+='<option value="'+yy+'">'+yy+' 年</option>';rsY.innerHTML=optY;var optM='';for(var mm=1;mm<=12;mm++){var mv=mm<10?'0'+mm:String(mm);optM+='<option value="'+mv+'">'+mm+' 月</option>'}rsM.innerHTML=optM;rsY.value=String(ry);rsM.value=(rm<10?'0':'')+rm;var syncRoadmapStart=function(){state.roadmapStart=rsY.value+'-'+rsM.value;saveState();updateDashboardWidgets()};rsY.addEventListener('change',syncRoadmapStart);rsM.addEventListener('change',syncRoadmapStart)}


  var raInput=document.getElementById('roadmapAgeInput');if(raInput){raInput.value=state.roadmapAge||27;raInput.addEventListener('change',function(){var v=parseInt(raInput.value)||27;v=Math.max(18,Math.min(70,v));raInput.value=v;state.roadmapAge=v;saveState();updatePlanAges()})}


  var tgInput=document.getElementById('targetGoalInput');if(tgInput){tgInput.value=state.targetGoal||2500000;tgInput.addEventListener('change',function(){var v=parseInt(tgInput.value)||2500000;v=Math.max(100000,Math.min(10000000,v));tgInput.value=v;state.targetGoal=v;saveState();updatePortfolio()});var tl=document.getElementById('targetLabel');if(tl)tl.textContent=fmt$(state.targetGoal||2500000)}


  updateWithdrawal();updateDCA();renderActivity();renderLogHeatmap();renderAnnualMatrix();renderCashLog();





  var ep=document.getElementById('exitPortfolio');if(ep){var saved=readRaw('exit_portfolio');if(saved)ep.value=saved;ep.addEventListener('change',function(){LS.setItem('exit_portfolio',ep.value);markDirty('exit_portfolio');autoPushDebounce()})}


  updateSidebarPrices();initPortfolio();document.getElementById('hmPricesCompact')?.addEventListener('click',function(e){var p=e.target.closest('.price-pill');if(!p)return;var s=p.dataset.sym;if(!s)return;document.getElementById('tfAsset').value=s;var pr=parseFloat(p.dataset.price);if(!isNaN(pr))document.getElementById('tfPrice').value=pr;syncTradeControls();updateTradeEstimate();/* v309：给出可见反馈 —— 高亮这一行（防止点串看不出），并把录入弹层打开 */try{var rows=document.querySelectorAll('#hmPricesCompact .price-pill');for(var i=0;i<rows.length;i+=1)rows[i].classList.remove('is-picked');p.classList.add('is-picked');setTimeout(function(){p.classList.remove('is-picked')},1400);}catch(err){logSwallowed('pricePick',err)}try{openTradeSheet()}catch(err){logSwallowed('pricePick',err)}});document.querySelectorAll('.collapsible-header').forEach(function(h){if(h.dataset.collapseBound==='1')return;h.dataset.collapseBound='1';h.addEventListener('click',function(e){if(e.target.closest('button,a,select,input,textarea,label,.btn,.switch'))return;var card=this.closest('.collapsible-card');if(!card)return;var willCollapse=!card.classList.contains('collapsed');card.classList.toggle('collapsed',willCollapse);this.setAttribute('aria-expanded',willCollapse?'false':'true')})});setTimeout(autoPull,300);setTimeout(doRebalance,500);;showFirstTimeGuide()}catch(e){console.error(e);reportError('boot: '+((e&&e.message)||e),(e&&e.stack)||'');document.body.innerHTML='<div style="padding:32px 20px;max-width:440px;margin:0 auto;font:15px/1.7 -apple-system,BlinkMacSystemFont,\'PingFang SC\',sans-serif;color:#17211b"><h2 style="font-size:18px;margin:0 0 10px">页面启动失败了</h2><p style="margin:0 0 14px;color:#6e7771">你的本地数据仍然保存在这台设备上，没有被清除。可以先点“重新加载”；若仍然失败，用“复制诊断信息”把详情发给开发者。</p><pre style="overflow:auto;padding:12px;border-radius:10px;background:#f3f5f2;color:#6e7771;font-size:12.5px;line-height:1.5;margin:0 0 16px">'+String((e&&e.message)||e).slice(0,300)+'</pre><div style="display:flex;gap:10px;flex-wrap:wrap"><button onclick="location.reload()" style="flex:1;min-width:120px;min-height:44px;border:0;border-radius:12px;background:#147a4b;color:#fff;font:inherit;font-weight:600;cursor:pointer">重新加载</button><button onclick="copyDiagnostics()" style="flex:1;min-width:120px;min-height:44px;border:1px solid #dfe4df;border-radius:12px;background:#fff;color:#17211b;font:inherit;cursor:pointer">复制诊断信息</button></div></div>'}


  var ht=document.querySelector('#holdBody');if(ht){ht=ht.parentElement.querySelector('thead');if(ht){var cols2=['sym','','','value','pnl','pnlPct',''];ht.style.cursor='pointer';ht.querySelectorAll('th').forEach(function(th){var c2=cols2[th.cellIndex];if(c2===holdSort.col)th.textContent+=' ↓';th.style.userSelect='none'});ht.addEventListener('click',function(e){var th=e.target.closest('th');if(!th)return;var col=cols2[th.cellIndex];if(!col)return;if(holdSort.col===col)holdSort.asc=!holdSort.asc;else{holdSort.col=col;holdSort.asc=false}updatePortfolio();var arr=holdSort.asc?' ↑':' ↓';ht.querySelectorAll('th').forEach(function(h,i){var c2=cols2[i];h.textContent=h.textContent.replace(/ [↑↓]$/,'')+(c2===holdSort.col?arr:'')})})}}
  window.__wealthReady=true;clearTimeout(window.__wealthBootTimer);document.documentElement.classList.remove('boot-slow');var fallback=document.getElementById('bootFallback');if(fallback)fallback.remove();


}


window.addEventListener('DOMContentLoaded',initAll);
function reportError(message,detail){try{var msg=String(message||'unknown').slice(0,300),det=String(detail||'').slice(0,1500);window.__lastError=msg+' | '+det;var key='wealth_err_'+msg.slice(0,60);var last=Number(sessionStorage.getItem(key)||0);if(Date.now()-last<300000)return;sessionStorage.setItem(key,String(Date.now()));fetch('/api/log',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({version:APP_BUILD,message:msg,detail:det,ua:navigator.userAgent,ts:Date.now()})}).catch(function(){})}catch(e){logSwallowed("reportError",e)}}
function copyDiagnostics(){try{var info=['版本 '+APP_BUILD,'时间 '+new Date().toISOString(),'URL '+location.href,'UA '+navigator.userAgent,'最近错误 '+(window.__lastError||'无')].join('\n');var fallback=function(){try{prompt('复制以下信息反馈：',info)}catch(e){logSwallowed("copyDiagnostics",e)}};if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(info).then(function(){try{showToast('诊断信息已复制')}catch(e){logSwallowed("copyDiagnostics",e)}},fallback)}else fallback()}catch(e){logSwallowed("copyDiagnostics",e)}}
window.addEventListener('error',function(e){reportError((e&&e.message)||'error',(e&&e.error&&e.error.stack)||((e&&e.filename)||'')+':'+((e&&e.lineno)||0))});
window.addEventListener('unhandledrejection',function(e){var r=e&&e.reason;reportError('unhandledrejection: '+((r&&r.message)||r),(r&&r.stack)||'')});

document.addEventListener('focusin',function(e){var el=e.target;if(!el||!el.tagName)return;var tg=el.tagName;if(tg!=='INPUT'&&tg!=='SELECT'&&tg!=='TEXTAREA')return;if(el.type==='checkbox'||el.type==='radio'||el.type==='range'||el.type==='file')return;if(window.innerWidth>800)return;clearTimeout(window.__kbScrollT);window.__kbScrollT=setTimeout(function(){try{var r=el.getBoundingClientRect();var vh=window.innerHeight||document.documentElement.clientHeight;if(r.bottom>vh*0.55||r.top<56){el.scrollIntoView({block:'center',behavior:'smooth'})}}catch(err){logSwallowed("copyDiagnostics",err)}},320)},true);
window.addEventListener('DOMContentLoaded',function(){renderSyncHealth();var source=document.getElementById('syncStatus');if(source)new MutationObserver(renderSyncHealth).observe(source,{childList:true,characterData:true,subtree:true})});
if('serviceWorker' in navigator){/* v512：桌面标签页切回前台/聚焦/定时自动检查更新 + SW_ACTIVATED 广播穿透多标签页 + 填表防打断；核心资源走网络优先短超时回落缓存，桌面 F5 首屏即最新。 */var SW_RELOAD_KEY='wealth_sw_reload_v1';var swHadController=!!navigator.serviceWorker.controller;var swReg=null,lastSwCheck=0,swPendingReload=false,swPendingTimer=0;function swIsOldBuild(){try{var c=navigator.serviceWorker.controller;if(!c||!c.scriptURL)return false;return c.scriptURL.indexOf('v='+APP_BUILD.replace(/^v/,''))<0}catch(e){return false}}function swHasActiveEditor(){try{if(document.querySelector('.qa-sheet.open,.modal-backdrop.open,#settingsDrawerInner.open'))return true;var ae=document.activeElement;if(ae&&/^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)&&ae.id!=='dsSearchInput')return true}catch(e){logSwallowed('swEditor',e)}return false}function swReloadOnce(why){var n=0;try{n=Number(sessionStorage.getItem(SW_RELOAD_KEY)||0)}catch(e){logSwallowed('swReload',e)}if(n>=2)return;try{sessionStorage.setItem(SW_RELOAD_KEY,String(n+1))}catch(e){logSwallowed('swReload',e)}try{console.warn('[wealth] 自动刷新到 '+APP_BUILD+'（'+why+'）')}catch(e){logSwallowed('swReload',e)}location.reload()}function swApplyUpdate(why){if(!swHasActiveEditor()){swReloadOnce(why);return}if(swPendingReload)return;swPendingReload=true;try{showToast('发现新版本，关闭窗口后自动更新','ok')}catch(e){logSwallowed('swToast',e)}swPendingTimer=setInterval(function(){if(!swHasActiveEditor()){clearInterval(swPendingTimer);swPendingTimer=0;swPendingReload=false;swReloadOnce(why+'-deferred')}},1200)}function swNudgeWaiting(reg){try{if(reg&&reg.waiting)reg.waiting.postMessage('SKIP_WAITING')}catch(e){logSwallowed('swWaiting',e)}}function swCheckUpdate(force){if(!swReg)return;var now=Date.now();if(!force&&now-lastSwCheck<20000)return;lastSwCheck=now;swReg.update().then(function(){swNudgeWaiting(swReg)}).catch(function(){})}navigator.serviceWorker.addEventListener('controllerchange',function(){if(!swHadController)return;swApplyUpdate('controllerchange')});navigator.serviceWorker.addEventListener('message',function(ev){var d=ev&&ev.data;if(!d||d.type!=='SW_ACTIVATED'||!d.cache)return;if(d.cache!==('wealth-'+APP_BUILD))swApplyUpdate('sw-activated')});setTimeout(function(){try{sessionStorage.removeItem(SW_RELOAD_KEY)}catch(e){logSwallowed('swReload',e)}},6000);document.addEventListener('visibilitychange',function(){if(document.visibilityState==='visible')swCheckUpdate(false)});window.addEventListener('focus',function(){swCheckUpdate(false)});window.addEventListener('online',function(){swCheckUpdate(true)});setInterval(function(){if(document.visibilityState==='visible')swCheckUpdate(false)},300000);navigator.serviceWorker.register('/sw.js?v=536',{updateViaCache:'none'}).then(function(reg){swReg=reg;swNudgeWaiting(reg);reg.addEventListener('updatefound',function(){var nw=reg.installing;if(!nw)return;nw.addEventListener('statechange',function(){if(nw.state==='installed')swNudgeWaiting(reg)})});lastSwCheck=Date.now();return reg.update()}).then(function(){setTimeout(function(){if(swIsOldBuild())swApplyUpdate('stale-controller')},1500)}).catch(function(){})}


/* ===== Toast 通知 ===== */


function formError(msg,fieldId){try{showToast(msg,'err')}catch(e){logSwallowed("formError",e)}if(fieldId){var el=document.getElementById(fieldId);if(el){el.classList.add('is-invalid');setTimeout(function(){el.classList.remove('is-invalid')},1500)}}}
var TOAST_OK_SVG='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.3 4.3L19 7"/></svg>';
var TOAST_ERR_SVG='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg>';
function showToast(msg,type,undoFn){var t=document.getElementById('syncToast');if(!t)return;if(undoFn)pushSoon(60);if(t._undoActive&&!undoFn)return;clearTimeout(t._timer);t.onclick=null;t.style.cursor=undoFn?'default':'';var icon=type==='err'?TOAST_ERR_SVG:TOAST_OK_SVG;t._undoActive=!!undoFn;if(undoFn){t.className='sync-toast toast-undo show '+(type||'');t.innerHTML='<span class="toast-icon"></span><span class="toast-msg"></span><button type="button" class="toast-action">\u64a4\u9500</button>';t.querySelector('.toast-icon').innerHTML=icon;t.querySelector('.toast-msg').textContent=msg;t.querySelector('.toast-action').addEventListener('click',function(ev){ev.stopPropagation();clearTimeout(t._timer);t.className='sync-toast';t._undoActive=false;undoFn();pushSoon(60)});t._timer=setTimeout(function(){t.className='sync-toast';t._undoActive=false},8000)}else{var dur=type==='ok'?3000:2500;t.className='sync-toast show '+(type||'');t.innerHTML='<span class="toast-icon"></span><span class="toast-msg"></span>';t.querySelector('.toast-icon').innerHTML=icon;t.querySelector('.toast-msg').textContent=msg;t._timer=setTimeout(function(){t.className='sync-toast'},dur)}}function showFirstTimeGuide(){if(readRaw('wealth_first_time'))return;if(!trades.length&&!cashLog.length){setTimeout(function(){var sb=document.getElementById('syncStatus');if(sb&&sb.parentElement){sb.parentElement.insertAdjacentHTML('afterbegin','<div id="ftGuide" style="padding:8px 12px;background:var(--accent-l);border-radius:8px;font-size:11.5px;color:var(--accent);margin-bottom:8px;line-height:1.6;border-left:3px solid var(--accent);">👋 <b>首次使用？</b><br>📂 有备份文件 → 📥 导入<br>☁️ 有云端Token → ⬇ 下载</div>')}},1000)}LS.setItem('wealth_first_time','1')}





function cashEntryDate(){var el=document.getElementById('hmCashDate');var v=el&&el.value?String(el.value).trim():'';return /^\d{4}-\d{2}-\d{2}$/.test(v)?v:localDate()}
function pushCashLogEntry(entry){cashLog.push(entry);cashLog.sort(function(a,b){return String(a.date||'').localeCompare(String(b.date||''))});saveCashLog()}
function updateHoldCash(){var ts=0,tb=0;trades.forEach(function(t){var a=Math.abs(t.shares)*t.price;if(t.shares<0)ts+=a;else tb+=a});var nc=getNetCash();document.getElementById('hmCash').textContent=fmtFull(nc);document.getElementById('hmDep').textContent=fmtFull((cashLog||[]).reduce(function(s,l){return s+(l.type.indexOf('\u5165\u91d1')>=0?l.amount:0)},0));document.getElementById('hmSel').textContent=fmtFull(ts);document.getElementById('hmBuy').textContent=fmtFull(tb)}document.getElementById('hmDeposit').addEventListener('click',function(){var v=parseFloat(document.getElementById('hmCashAmt').value);if(isNaN(v)||v<=0)return formError('请输入入金金额','hmCashAmt');var dt=cashEntryDate();cashBalance+=v;saveCash();pushCashLogEntry({id:Date.now(),date:dt,time:new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}),type:'入金',amount:v});document.getElementById('hmCashAmt').value='';addActivity('入金 '+fmtFull(v)+(dt!==localDate()?' · '+dt:''));refreshCashUI()});document.getElementById('hmWithdraw').addEventListener('click',function(){var v=parseFloat(document.getElementById('hmCashAmt').value),available=getNetCash();if(isNaN(v)||v<=0)return formError('请输入出金金额','hmCashAmt');if(v>available){showToast('可用现金不足：申请 '+fmtFull(v)+'，当前可用 '+fmtFull(available),'err');return}var dt=cashEntryDate();cashBalance-=v;saveCash();pushCashLogEntry({id:Date.now(),date:dt,time:new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}),type:'出金',amount:v});document.getElementById('hmCashAmt').value='';addActivity('出金 '+fmtFull(v)+(dt!==localDate()?' · '+dt:''));refreshCashUI()});





var doRebalance=function(){var rows=[];var holdings={};for(var i=0;i<trades.length;i++){var t=trades[i];if(!holdings[t.symbol])holdings[t.symbol]={shares:0,cost:0};holdings[t.symbol].shares+=Number(t.shares)}var totalV=0;for(var sym in holdings){var h=holdings[sym];if(h.shares<=0)continue;var v=h.shares*(livePrices[sym]||0);if(v>0){rows.push({sym:sym,shares:h.shares,priced:!!livePrices[sym],value:v});totalV+=v}}updateRebalance(rows,totalV)};


document.body.addEventListener('click',function(e){var btn=e.target.closest('.rb-mode-btn');if(!btn)return;document.querySelectorAll('.rb-mode-btn').forEach(function(b){b.classList.remove('active')});btn.classList.add('active');rebalanceMode=btn.dataset.mode;doRebalance()});


document.getElementById('tradeFilterSym')?.addEventListener('change',function(){updateTradeList()});


document.getElementById('cashFilter')?.addEventListener('change',function(){renderCashLog()});


document.getElementById('btnRebalanceRecalc').addEventListener('click',doRebalance);
/* 首次进入就按当前持仓和缓存行情算一遍，别让用户先点「重算」才看到建议 */
window.__doRebalance=doRebalance;
doRebalance();





document.getElementById('btnClearTrades').addEventListener('click',function(){if(!trades.length)return;showApproval({title:'清空交易记录',message:'将删除本机全部 '+trades.length+' 条交易记录。清空后仍可点击底部提示条撤销。',confirmText:'清空 '+trades.length+' 条',onConfirm:function(){var old=trades.slice();trades=[];saveTrades();updatePortfolio();showToast('已清空 '+old.length+' 笔交易','ok',function(){trades=old.slice();saveTrades();updatePortfolio();showToast('已恢复 '+old.length+' 笔交易')})}})});





document.getElementById('btnClearCashLog').addEventListener('click',function(){if(!cashLog.length)return;showApproval({title:'清空资金流水',message:'将删除本机全部 '+cashLog.length+' 条资金流水，并把现金余额重置为 0。清空后可点击底部提示条撤销。',confirmText:'清空 '+cashLog.length+' 条',onConfirm:function(){var oldCash=cashLog.slice(),oldBal=cashBalance;cashLog=[];saveCashLog();cashBalance=0;saveCash();refreshCashUI();showToast('已清空 '+oldCash.length+' 条流水','ok',function(){cashLog=oldCash.slice();saveCashLog();cashBalance=oldBal;saveCash();refreshCashUI();showToast('已恢复资金流水')})}})});





document.getElementById('btnClearActivity').addEventListener('click',function(){var acts=[];try{acts=JSON.parse(readRaw(ACTIVITY_KEY)||'[]')}catch(e){logSwallowed("updateHoldCash",e)}if(!acts.length)return;showApproval({title:'清空操作日志',message:'将删除全部 '+acts.length+' 条操作日志。清空后可点击底部提示条撤销。',confirmText:'清空 '+acts.length+' 条',onConfirm:function(){var old=acts.slice();LS.setItem(ACTIVITY_KEY,'[]');markDirty('activities');renderActivity();showToast('已清空 '+old.length+' 条日志','ok',function(){LS.setItem(ACTIVITY_KEY,JSON.stringify(old));markDirty('activities');renderActivity();showToast('已恢复操作日志');autoPushDebounce()});autoPushDebounce()}})});







/* ===== 云端同步 ===== */









/* ===== 同步状态追踪 (dirty / cloudTs) — 防止静默覆盖 ===== */
var SYNC_STATE_KEY=KEYS.syncState;
var SYNC_KEYS=SYNC_FIELDS.slice();   // 与 payload 组装共用同一份清单，避免再次漂移
function loadSyncState(){try{var s=JSON.parse(readRaw(SYNC_STATE_KEY)||'{}');s.dirty=s.dirty||{};s.cloudTs=s.cloudTs||{};s.pendingConflicts=Array.isArray(s.pendingConflicts)?s.pendingConflicts:[];s.lastSyncAt=Number(s.lastSyncAt)||0;s.lastSyncErrorAt=Number(s.lastSyncErrorAt)||0;s.lastSyncDirection=s.lastSyncDirection||'';s.lastPushAt=Number(s.lastPushAt)||0;s.lastPullAt=Number(s.lastPullAt)||0;return s}catch(e){return{dirty:{},cloudTs:{},pendingConflicts:[],lastSyncAt:0,lastSyncErrorAt:0,lastSyncDirection:'',lastPushAt:0,lastPullAt:0}}}
function saveSyncState(s){try{LS.setItem(SYNC_STATE_KEY,JSON.stringify(s))}catch(e){logSwallowed("saveSyncState",e)}/* v441：迁移标记只在"确实还有没推上去的键"时才有意义。全部干净了还不清掉，autoPull 会被永久短路成 autoPush —— 设备就再也拉不到云端更新。 */try{if(readRaw(KEYS.coreMigrationV4)==='1'&&SYNC_KEYS.every(function(k){return !(s&&s.dirty&&s.dirty[k])}))removeKey(KEYS.coreMigrationV4)}catch(e){logSwallowed("clearCoreMigration",e)}if(document.readyState!=='loading')renderSyncHealth()}
function recordSyncSuccess(direction,timestamp){try{var s=loadSyncState();s.lastSyncAt=Number(timestamp)||Date.now();s.lastSyncDirection=direction||'check';if(s.lastSyncDirection==='push')s.lastPushAt=s.lastSyncAt;else if(s.lastSyncDirection==='pull')s.lastPullAt=s.lastSyncAt;s.lastSyncErrorAt=0;s.lastSyncError='';s.failStreak=0;saveSyncState(s);renderSyncHealth()}catch(e){logSwallowed("recordSyncSuccess",e)}}
function recordSyncFailure(timestamp,message){try{var s=loadSyncState();s.lastSyncErrorAt=Number(timestamp)||Date.now();s.lastSyncError=String(message||'').slice(0,200);s.failStreak=(Number(s.failStreak)||0)+1;saveSyncState(s);renderSyncHealth()}catch(e){logSwallowed("recordSyncFailure",e)}}
function setSyncConflicts(conflicts){var s=loadSyncState();s.pendingConflicts=Array.from(new Set(conflicts||[]));saveSyncState(s);renderSyncHealth()}
function renderSyncHealth(){var s=loadSyncState();var h=syncHealthSummary(s,{configured:!!(typeof syncCfg!=='undefined'&&syncCfg&&syncCfg.url),keys:SYNC_KEYS,backupAt:Number(readRaw('lastBackupTime'))||0,formatTime:formatHealthTime});renderSyncHealthView(document,h,{state:s,afterRender:updateSyncBanner})}
function markDirty(key){var s=loadSyncState();if(!s.dirty[key]){s.dirty[key]=true;saveSyncState(s)}}
function clearDirty(key){var s=loadSyncState();s.dirty[key]=false;saveSyncState(s)}
function setCloudTs(key,ts){var s=loadSyncState();s.cloudTs[key]=normalizeSyncTs(ts)||Date.now();saveSyncState(s)}
function hasLocalData(key){
  if(key==='trades')return trades.length>0;
  if(key==='cashBalance')return readRaw(CB_KEY)!==null;
  if(key==='cashLog')return cashLog.length>0;
  if(key==='state')return readRaw(LSKEY)!==null;
  if(key==='activities')return(JSON.parse(readRaw(ACTIVITY_KEY)||'[]')).length>0;
  if(key==='exit_portfolio')return readRaw('exit_portfolio')!==null;
  if(key==='watchlist')return readRaw('wealth_watchlist_v1')!==null;
  return false;
}
function hasCloudData(key,cv){
  if(cv===undefined||cv===null)return false;
  return true;
}
function isEmptyCloudVal(cv){if(cv===undefined||cv===null)return true;if(Array.isArray(cv))return cv.length===0;if(typeof cv==='object')return Object.keys(cv).length===0;if(typeof cv==='string')return cv==='';if(typeof cv==='number')return cv===0;return false}
function localValOf(key){
  if(key==='trades')return trades;
  if(key==='cashBalance')return cashBalance;
  if(key==='cashLog')return cashLog;
  /* 强制上传、冲突合并、快照都走这里：state 出本机前必须把展示币种固定成 USD */
  if(key==='state')return Object.assign({},state,{displayCurrency:'USD'});
  if(key==='activities')return JSON.parse(readRaw(ACTIVITY_KEY)||'[]');
  if(key==='exit_portfolio')return readRaw('exit_portfolio')||'';
  if(key==='watchlist')return watchList;
  return undefined;
}
function applyCloudVal(key,val){
  if(key==='trades'){trades=normalizeTrades(val);saveTradesNoPush()}
  else if(key==='cashBalance'){if(typeof val!=='number'||isNaN(val))val=0;cashBalance=val;saveCashNoPush()}
  else if(key==='cashLog'){cashLog=normalizeCashLogs(val);saveCashLogNoPush()}
else if(key==='state'){state=normalizeState(val);configureCurrency(state.displayCurrency,usdCnyRate);saveStateNoPush();renderCurrencyInfo();syncStateInputs();try{updateDCA()}catch(e){logSwallowed('applyCloudState',e)}}
  else if(key==='activities'){LS.setItem(ACTIVITY_KEY,JSON.stringify(normalizeActivities(val)))}
  else if(key==='exit_portfolio'){LS.setItem('exit_portfolio',val);var ep=document.getElementById('exitPortfolio');if(ep)ep.value=val}
  else if(key==='watchlist'){
    watchList=mergeWatchlist(watchList,val);   // 并集：云端项在前，本地独有的补上，按代码去重
    LS.setItem(WATCH_KEY,JSON.stringify(watchList));
    renderWatch();renderWatchManage();
    var hasUnquoted=normalizeWatchlist(watchList).some(function(it){return it&&it.enabled&&!watchQuotes[it.sym]});
    if(hasUnquoted){
      var kick=function(){try{fetchMarketData()}catch(e){logSwallowed('watchlist:fetch',e)}};
      if(marketInFlight)marketInFlight.then(kick,kick);
      else kick();
    }
  }
}
function buildPushData(dirtyOnly){
  var st=loadSyncState();
  var payload=buildSyncPayload({dirtyOnly:!!dirtyOnly,dirty:st.dirty||{},cloudTs:st.cloudTs||{},read:{
    trades:function(){return trades},
    cashBalance:function(){return cashBalance},
    cashLog:function(){return cashLog},
    /* 云端永远存美元：人民币只是本机展示层，绝不能把 displayCurrency 推到云端。 */
    state:function(){return Object.assign({},state,{displayCurrency:'USD'})},
    activities:function(){return JSON.parse(readRaw(ACTIVITY_KEY)||'[]')},
    exit_portfolio:function(){return readRaw('exit_portfolio')||''},
    watchlist:function(){return watchList}
  },readPrices:function(){return JSON.parse(readRaw(PRICE_KEY)||'{}')}});
  /* v441：还没被用户确认的冲突键不许自动重推 —— 否则每次重试都带旧版本号撞 409，
     重试链会退化成每秒一次的同步死循环（线上实测 failStreak 一路涨到 70+）。 */
  var pc=st.pendingConflicts||[];
  if(pc.length)pc.forEach(function(k){delete payload[k];if(payload.__expectedVersions)delete payload.__expectedVersions[k]});
  return payload;
}

/* 退出登录：清掉服务端的会话 cookie，然后回登录页（/login 不走 SW 缓存） */
function logoutNow(){var go=function(){location.replace('/login')};try{fetchWithTimeout('/api/logout',{method:'POST'}).then(go,go)}catch(e){go()}}
/* ===== v305 回退按钮：本地快照 + 24 小时撤销条（纯前端；恢复后走现有同步推回云端） ===== */
var CLEAR_SNAP_KEY='wealth_clear_snapshot_v1',CLEAR_SNAP_TTL=24*60*60*1000;
function readClearSnapshot(){try{var s=JSON.parse(LS.getItem(CLEAR_SNAP_KEY)||'null');if(!s||!s.data||!s.ts)return null;if(Date.now()-s.ts>CLEAR_SNAP_TTL){LS.removeItem(CLEAR_SNAP_KEY);return null}return s}catch(e){return null}}
function hideClearUndoBar(){var b=document.getElementById('clearUndoBar');if(b){if(b._t)clearInterval(b._t);b.remove()}}
function restoreClearSnapshot(){
  var s=readClearSnapshot();
  if(!s){showToast('快照已过期，没有可恢复的数据','err');hideClearUndoBar();return}
  showApproval({title:'撤销清除',message:'把清除前的数据恢复回来，并立即推回云端。\n\n如果清除后你又录了新数据，这段新记录会被覆盖。',confirmText:'确认恢复',danger:false,onConfirm:function(){
    var n=0;Object.keys(s.data).forEach(function(k){try{applyCloudVal(k,s.data[k]);markDirty(k);n+=1}catch(e){logSwallowed("restoreClearSnapshot",e)}});
    try{LS.removeItem(CLEAR_SNAP_KEY)}catch(e){logSwallowed("restoreClearSnapshot",e)}
    try{initTradeIds();updatePortfolio();updateSidebar();renderCashLog();renderActivity()}catch(e){logSwallowed("restoreClearSnapshot",e)}
    hideClearUndoBar();
    showToast('已恢复清除前的数据，正在同步回云端','ok');
    pushSoon(300);
  }});
}
function renderClearUndoBar(){
  var s=readClearSnapshot();
  if(!s){hideClearUndoBar();return}
  var bar=document.getElementById('clearUndoBar');
  if(!bar){bar=document.createElement('div');bar.id='clearUndoBar';bar.className='clear-undo-bar';bar.setAttribute('role','status');document.body.appendChild(bar)}
  bar.innerHTML='<span class="cub-text"></span><button type="button" class="cub-btn" id="clearUndoBtn">撤销</button><button type="button" class="cub-x" id="clearUndoDismiss" aria-label="关闭提示条">×</button>';
  bar.querySelector('.cub-text').textContent='已清除全部数据 · 可撤销';
  bar.querySelector('#clearUndoBtn').addEventListener('click',restoreClearSnapshot);
  /* × 只是把提示条收起来，不删快照 —— 之后还能在「设置 → 数据与备份 → 云端快照」里恢复 */
  bar.querySelector('#clearUndoDismiss').addEventListener('click',hideClearUndoBar);
  var left=Math.max(0,CLEAR_SNAP_TTL-(Date.now()-s.ts));
  var hh=Math.floor(left/3600000),mm=Math.floor(left%3600000/60000);
  bar.querySelector('.cub-text').textContent='已清除全部数据 · 还剩 '+hh+':'+(mm<10?'0':'')+mm+' 可撤销';
  if(bar._t)clearInterval(bar._t);
  bar._t=setInterval(function(){var t=readClearSnapshot();if(!t){hideClearUndoBar();return}var l=Math.max(0,CLEAR_SNAP_TTL-(Date.now()-t.ts));var H=Math.floor(l/3600000),M=Math.floor(l%3600000/60000);var tx=bar.querySelector('.cub-text');if(tx)tx.textContent='已清除全部数据 · 还剩 '+H+':'+(M<10?'0':'')+M+' 可撤销'},30000);
}
setTimeout(renderClearUndoBar,900);
/* v306 方案 B：云端快照列表 —— 清除前由服务端留一份，换设备也能恢复 */
function closeSnapshotSheet(){var s=document.getElementById('snapshotSheet');if(!s)return;var p=s.querySelector('.qa-panel');if(p)p.style.transform='';s.classList.remove('open')}
function confirmRestoreSnapshot(id){
  showApproval({title:'从云端快照恢复',message:'会用这份快照覆盖当前的云端数据，然后重新拉取到本机。\n\n快照之后新录的数据会丢失，请确认。',confirmText:'恢复',danger:false,holdMs:3000,onConfirm:function(){
    fetchWithTimeout('/api/snapshots/restore',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:Number(id)})}).then(function(r){return r.json().catch(function(){return{}})}).then(function(j){
      if(!j||!j.ok){showToast('恢复失败：'+((j&&j.error)||'未知错误'),'err');return}
      closeSnapshotSheet();
      showToast('已从云端快照恢复，正在重新拉取…','ok');
      /* v442：快照可能来自旧版本（含 IBIT 等已退役标的）。恢复后先按当前核心仓规整一遍再重载，
         否则会出现"界面只认三只 ETF、账本里还留着旧标的"的半恢复状态。 */
      var normalizeRemote=function(){return fetchWithTimeout('/api/sync?ts='+Date.now()).then(function(r){return r.json()}).then(function(j){
        var d=(j&&j.data)||{},body={};
        if(Array.isArray(d.trades))body.trades=normalizeTrades(d.trades);
        if(Array.isArray(d.cashLog))body.cashLog=normalizeCashLogs(d.cashLog);
        if(Array.isArray(d.watchlist))body.watchlist=normalizeWatchlist(d.watchlist);
        if(!Object.keys(body).length)return null;
        return fetchWithTimeout('/api/sync',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
      })};
      normalizeRemote().catch(function(){return null}).then(function(){location.reload()});
    }).catch(function(){showToast('恢复失败，请稍后再试','err')});
  }});
}
function openSnapshotSheet(){
  var sh=document.getElementById('snapshotSheet');
  if(!sh){
    sh=document.createElement('div');sh.id='snapshotSheet';sh.className='qa-sheet';
    sh.innerHTML='<div class="qa-panel"><div class="qa-title">云端快照</div><div class="snapshot-list" id="snapshotList"></div><button type="button" class="btn btn-out" id="snapshotClose" style="width:100%;margin-top:12px;">关闭</button></div>';
    sh.addEventListener('click',function(e){if(e.target===sh)closeSnapshotSheet()});
    sh.querySelector('#snapshotClose').addEventListener('click',closeSnapshotSheet);
    try{enableSheetDrag(sh.querySelector('.qa-panel'),closeSnapshotSheet)}catch(e){logSwallowed("openSnapshotSheet",e)}
    document.body.appendChild(sh);
  }
  sh.classList.add('open');
  var list=sh.querySelector('#snapshotList');
  var tip=document.createElement('div');tip.className='table-empty';tip.textContent='正在读取…';
  list.textContent='';list.appendChild(tip);
  fetchWithTimeout('/api/snapshots?limit=5').then(function(r){return r.ok?r.json():null}).then(function(j){
    list.textContent='';
    if(!j||!j.ok){var e1=document.createElement('div');e1.className='table-empty';e1.textContent='读取失败，请检查登录状态';list.appendChild(e1);return}
    if(!j.snapshots.length){var e2=document.createElement('div');e2.className='table-empty';e2.textContent='还没有云端快照 · 点「清除所有数据」时会自动留一份';list.appendChild(e2);return}
    j.snapshots.forEach(function(s){
      var sum={};try{sum=JSON.parse(s.summary||'{}')}catch(e){logSwallowed("openSnapshotSheet",e)}
      var when=new Date(s.createdAt).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
      var row=document.createElement('div');row.className='snapshot-row';
      var meta=document.createElement('div');meta.className='snapshot-meta';
      var b=document.createElement('b');b.textContent=when;
      var small=document.createElement('small');small.textContent=(sum.trades||0)+' 笔交易 · 现金 '+fmtFull(Number(sum.cash)||0);
      meta.appendChild(b);meta.appendChild(small);
      var btn=document.createElement('button');btn.type='button';btn.className='btn btn-out btn-sm';btn.textContent='恢复';
      btn.addEventListener('click',function(){confirmRestoreSnapshot(s.id)});
      row.appendChild(meta);row.appendChild(btn);list.appendChild(row);
    });
  }).catch(function(){list.textContent='';var e3=document.createElement('div');e3.className='table-empty';e3.textContent='读取失败，请稍后再试';list.appendChild(e3)});
}
(function(){var b=document.getElementById('btnCloudSnapshots');if(b)b.addEventListener('click',openSnapshotSheet)})();
function clearAllData(){
  var cfg=syncCfg||{}; var base=(cfg.url||location.origin).replace(/\/$/,'');
  /* v302：不再用 cfg.token 判断"有没有云端"——token 已退役，登录后走的是会话 cookie。
     旧写法让非主账号（localStorage 里没有历史 token）走进"只清本机"分支，
     云端数据原样保留，重载后又被拉回来，表现就是"点了没反应"。 */
  showApproval({title:'清除全部数据',message:'确定清除本地与云端的全部投资数据？\n\n请先确认已导出完整备份。云端清除成功后才会清理本机。\n\n（误删可在 24 小时内用底部横条一键撤销）',confirmText:'清除全部',holdMs:3000,onConfirm:function(){
  /* v442：云端清空必须覆盖全部同步键 —— 漏了 watchlist 的话，重载后观察列表又被拉回来，"清除"等于没清。 */
  var empty={trades:[],cashBalance:0,cashLog:[],state:{},activities:[],exit_portfolio:'',prices:{},watchlist:[]};
  /* v305 方案A：先留一份快照，万一误删能一键撤回（24 小时有效） */
  try{var snap={ts:Date.now(),data:{}};SYNC_KEYS.forEach(function(k){try{snap.data[k]=localValOf(k)}catch(e){logSwallowed("clearAllData",e)}});LS.setItem(CLEAR_SNAP_KEY,JSON.stringify(snap))}catch(e){logSwallowed("clearAllData",e)}
  var clearLocal=function(){
    /* v442：本地也按"账号名下全部数据"清 —— 观察列表 / 记录分段 / v433 归档 / 汇率与市值缓存都要走，
       否则用户看到的是"清除了但观察列表还在"。CLEAR_SNAP_KEY 要留着 —— 那是 24 小时撤销条的唯一凭据。 */
    ['wealth_trades_v2','wealth_cash_v2','wealth_cashlog_v2','wealth_dashboard_v2','wealth_activity_v1','exit_portfolio','wealth_prices_v2','wealth_sync_state','lastBackupTime','wealth_alert_snooze_v1','wealth_watchlist_v1','wealth_records_segment_v1','wealth_legacy_core_v4','wealth_fx_usd_cny_v1','wealth_marketcap_v3'].forEach(function(k){try{removeKey(k)}catch(e){logSwallowed("clearAllData",e)}});
    location.reload();
  };
  showToast('正在清除云端数据');
  var clrHeaders={'Content-Type':'application/json'};if(cfg.token)clrHeaders['X-Auth-Token']=cfg.token;
  // __snapshotBefore：让云端先把"清除前"的样子存成一份快照（方案 B），再落空值
  fetchWithTimeout(base+'/api/sync',{method:'POST',headers:clrHeaders,body:JSON.stringify(Object.assign({__snapshotBefore:true},empty))}).then(function(r){
    // 没有云端后端（静态部署）→ 只清本机；401 说明登录失效，此时绝不能清本机，
    // 否则云端数据会在下次进入时被拉回来，用户会以为"清了个寂寞"。
    if(r.status===404)return{ok:true,noCloud:true};
    return r.json().catch(function(){return{}}).then(function(body){
      if(r.ok&&(!body||body.ok!==false))return body||{ok:true};
      var err=new Error(r.status===401?'登录状态已失效，请重新登录后再清除（数据未改动）':((body&&body.error)||('HTTP '+r.status)));
      err.status=r.status;throw err;
    });
  }).then(function(){clearLocal()}).catch(function(e){showToast('云端清除失败，本地数据已保留：'+e.message,'err')});
  }});
}

function showSyncConflict(conflicts,pendingCloud){
  setSyncConflicts(conflicts);
  openConflictModal({doc:document,conflicts:conflicts,labels:SYNC_KEY_LABELS,
    onAllLocal:function(modal){var payload={};try{SYNC_KEYS.forEach(function(k){payload[k]=localValOf(k)})}catch(e){logSwallowed("showSyncConflict",e)}showBusyToast('正在以本机数据覆盖云端');syncFetchWithoutHealth('POST',payload).then(function(){conflicts.forEach(function(k){try{clearDirty(k)}catch(e){logSwallowed("showSyncConflict",e)}});var st=loadSyncState();st.pendingConflicts=[];st.lastSyncErrorAt=0;st.lastSyncError='';st.failStreak=0;saveSyncState(st);setSyncConflicts([]);modal.remove();showToast('已用本机数据覆盖云端','ok');renderSyncHealth()}).catch(function(e){showToast('上传失败：'+(e&&e.message?e.message:'未知错误'),'err')})},
    onConfirm:function(modal,picks){var applied=[],kept=[];conflicts.forEach(function(k){if(picks[k]==='cloud'){applyCloudVal(k,pendingCloud[k]);clearDirty(k);applied.push(k)}else{markDirty(k);kept.push(k)}});setSyncConflicts([]);modal.remove();if(applied.length){/* v441：选了云端就是"冲突已解决"，失败计数必须清零，否则数据健康会一直挂着"同步需重试"。 */var _cs=loadSyncState();_cs.failStreak=0;_cs.lastSyncErrorAt=0;_cs.lastSyncError='';saveSyncState(_cs);initTradeIds();updatePortfolio();updateSidebar();renderCashLog();showToast('已使用云端: '+applied.map(function(k){return SYNC_KEY_LABELS[k]||k}).join(', '),'ok');autoPushDebounce()}if(kept.length)pushKeysForce(kept,'已用本机数据覆盖云端');else if(!applied.length)showToast('已保留本地数据','ok')}})
}

function stableStr(v){if(Array.isArray(v))return '['+v.map(stableStr).join(',')+']';if(v&&typeof v==='object'){return '{'+Object.keys(v).sort().map(function(k){return JSON.stringify(k)+':'+stableStr(v[k])}).join(',')+'}'}return JSON.stringify(v)}var autoPushTimer=null;function autoPushDebounce(){if(!syncCfg||!syncCfg.url)return;clearTimeout(autoPushTimer);autoPushTimer=setTimeout(autoPush,700)}
function pushSoon(delay){if(!syncCfg||!syncCfg.url)return;clearTimeout(autoPushTimer);autoPushTimer=setTimeout(autoPush,delay===undefined?60:delay)}
function pushNow(){pushSoon(0)}
var syncBarTimer=null;
function setSyncBar(state,text){clearTimeout(syncBarTimer);var r=applySyncBar(document,state,text);if(r.holdMs)syncBarTimer=setTimeout(function(){setSyncBar('')},r.holdMs)}
function syncClockText(){return syncClockTime()}
function pushPendingSoon(delay){try{if(pendingDirtyKeys(loadSyncState(),SYNC_KEYS).length>0)pushSoon(delay)}catch(e){logSwallowed("pushPendingSoon",e)}}
function pushedKeysOf(data){return pushedKeysList(data,SYNC_KEYS)}
function pushKeysForce(keys,label){if(!keys||!keys.length)return;if(!syncCfg||!syncCfg.url)return;var payload={};keys.forEach(function(k){payload[k]=localValOf(k)});setSyncBar('busy','正在覆盖云端…');syncFetchWithoutHealth('POST',payload).then(function(r){keys.forEach(function(k){clearDirty(k);if(r&&r.ts)setCloudTs(k,r.ts)});/* v441：快照必须在清脏之后再读 —— 先读后清会把 dirty=true 原样写回去，界面就一直卡在"等待云同步"。 */var st=loadSyncState();st.pendingConflicts=[];st.lastSyncErrorAt=0;st.lastSyncError='';st.failStreak=0;saveSyncState(st);setSyncConflicts([]);try{recordSyncSuccess('push',(r&&r.ts)||Date.now())}catch(e){logSwallowed('pushKeysForce:record',e)}setSyncBar('ok','已覆盖云端 '+syncClockText());showToast(label||'已用本机数据覆盖云端','ok')}).catch(function(e){setSyncBar('err','覆盖失败：'+((e&&e.message)||'未知错误'))})}
function healPushConflict(data){var sent=pushedKeysOf(data);if(!syncCfg||!syncCfg.url){autoPull();return}setSyncBar('busy','正在核对…');syncFetchWithoutHealth('GET').then(function(r){if(!r||!r.data){setSyncBar('');autoPull();showToast('云端已有更新，请确认冲突','err');return}var meta=r.meta||{},st=loadSyncState();
var heal=planConflictHeal({sentKeys:sent,cloudData:r.data,meta:meta,state:st,normalizeTs:normalizeSyncTs,equal:function(key){return syncContentEqual(key,localValOf(key),r.data[key],normalizeState)}});
var diff=heal.diff;st.dirty=heal.dirty;st.cloudTs=heal.cloudTs;
  /* v441：先把冲突键登记下来（buildPushData 会跳过它们），再去拉取并弹窗。
     登记必须在 pull 之前，否则两次渲染之间的定时推送还会带着旧版本号再撞一次。 */
  if(diff.length)st.pendingConflicts=Array.from(new Set((st.pendingConflicts||[]).concat(diff)));
  saveSyncState(st);if(diff.length){setSyncBar('');showSyncConflict(diff,r.data);showToast('云端已有更新，请确认冲突','err')}else{setSyncBar('ok','已对齐云端 '+syncClockText());showToast('云端内容与本机一致，已自动对齐','ok')}}).catch(function(){setSyncBar('');pullForConflict();showToast('云端已有更新，请确认冲突','err')})}
/* v441：冲突时的拉取必须走"真拉取"。迁移期的 autoPull 短路成 autoPush，用它处理 409 会无限循环。 */
function pullForConflict(){try{if(typeof coreAutoPullBase==='function')return coreAutoPullBase()}catch(e){logSwallowed('pullForConflict',e)}return autoPull()}
function flushDirtyOnHide(){try{if(!syncCfg||!syncCfg.url)return;var st=loadSyncState();if(!pendingDirtyKeys(st,SYNC_KEYS).length)return;var payload=buildPushData(true);delete payload.__expectedVersions;var body=JSON.stringify(payload);if(!body||body.length>60000)return;fetch((syncCfg.url||location.origin).replace(/\/$/,'')+'/api/sync',{method:'POST',headers:{'Content-Type':'application/json','X-Auth-Token':syncCfg.token},body:body,keepalive:true}).catch(function(){})}catch(e){logSwallowed("flushDirtyOnHide",e)}}

(function initPendingPush(){var run=function(){pushPendingSoon(1500)};if(document.readyState==='loading'){document.addEventListener('DOMContentLoaded',run)}else{run()}})();

/* v316：网络恢复（VPN 重连、切回 WiFi）时自动补一次同步，不用等下一次打开 */
window.addEventListener('online',function(){try{autoPull();pushPendingSoon(300)}catch(e){logSwallowed("syncOnline",e)}});
document.addEventListener('visibilitychange',function(){if(document.visibilityState==='visible'&&!document.getElementById('conflictModal')){autoPull();pushPendingSoon(1200);refreshQuotesIfStale();updateAlerts()}else if(document.visibilityState==='hidden'){flushDirtyOnHide()}});window.addEventListener('pagehide',flushDirtyOnHide);var pushInFlight=false,pushQueued=false;
function autoPush(){if(pushInFlight){pushQueued=true;return}var data=buildPushData(true);if(shouldSkipPush(data,SYNC_KEYS))return;pushInFlight=true;var finish=function(){pushInFlight=false;if(pushQueued){pushQueued=false;setTimeout(autoPush,60)}};syncPushImpl(data).then(finish,finish)}/* v312 撤掉"先问版本号再拉全文"的两段式：数据只有 5KB，省下的下载量抵不过多出来的一轮往返（实测慢网络下会把同步拖到 20 秒以上）。现在打开就是一次 GET，和以前一样。 */function autoPull(){if(!syncCfg.url)return;syncFetch('GET').then(function(r){if(!r.data)return;var meta=r.meta||{};var ss=loadSyncState();var conflicts=[],pendingCloud={},pulled=[];var plan=planPullSync({keys:SYNC_KEYS,cloudData:r.data,meta:meta,state:ss,normalizeTs:normalizeSyncTs,hasCloud:hasCloudData,hasLocal:hasLocalData,isEmptyCloud:isEmptyCloudVal,equal:function(key){return syncContentEqual(key,localValOf(key),r.data[key],normalizeState)}});
var conflicts=plan.conflicts,pendingCloud=plan.pendingCloud,pulled=plan.applies;
plan.applies.forEach(function(key){applyCloudVal(key,r.data[key])});
ss.dirty=plan.dirty;ss.cloudTs=plan.cloudTs;saveSyncState(ss);
  if(r.data.prices){var lp=readPriceCache();var pm=mergePullPrices({cloud:r.data.prices,cache:lp,live:liveQuoteData});if(pm.changed){for(var pk in pm.patch)lp[pk]=pm.patch[pk];try{LS.setItem(PRICE_KEY,JSON.stringify(lp))}catch(e){logSwallowed("autoPull:prices",e)}for(var pv in pm.livePrices)livePrices[pv]=pm.livePrices[pv]}}bumpUiRev();initTradeIds();updateConsoleCashTotals();updatePortfolio();updateSidebarPrices();updateSidebar();renderCashLog();renderActivity();refreshAttribution();scheduleDailyPnl();if(conflicts.length)showSyncConflict(conflicts,pendingCloud)}).catch(function(){})}function saveTradesNoPush(){try{LS.setItem(TRADE_KEY,JSON.stringify(trades))}catch(e){console.error("保存交易记录失败:",e);showToast("保存失败，请导出数据后清理旧记录","err")}}function saveCashNoPush(){try{LS.setItem(CB_KEY,cashBalance.toString())}catch(e){console.error("保存现金余额失败:",e);showToast("保存失败，请导出数据后清理旧记录","err")}}function saveCashLogNoPush(){try{LS.setItem(CLOG_KEY,JSON.stringify(cashLog))}catch(e){console.error("保存现金流水失败:",e);showToast("保存失败，请导出数据后清理旧记录","err")}}function saveStateNoPush(){try{LS.setItem(LSKEY,JSON.stringify(state))}catch(e){console.error("保存投资参数失败:",e);showToast("保存失败，请导出数据后清理旧记录","err")}}function syncPushImpl(data){return syncFetch('POST',data).then(function(r){var el=document.getElementById('syncStatus');if(el){el.textContent='已上传 '+new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'});el.style.color='var(--accent)'}Object.keys(data).forEach(function(k){if(SYNC_KEYS.indexOf(k)>=0){clearDirty(k);setCloudTs(k,(r.ts||Date.now()))}})}).catch(function(error){if(error&&error.status===409){healPushConflict(data);return}/* 其它失败（断网 / 401 / 429 / 5xx）以前完全静默，用户会以为"已经同步了"；现在明确提示，dirty 保留等重试 */var st=syncFailureText(error,(typeof navigator!=='undefined'&&navigator.onLine===false));try{setSyncBar('err',st)}catch(e){logSwallowed("syncPushImpl",e)}try{if(!window.__syncErrAt||Date.now()-window.__syncErrAt>60000){window.__syncErrAt=Date.now();showToast(st,'err')}}catch(e){logSwallowed("syncPushImpl",e)}})} var SYNC_KEY=KEYS.syncConfig;var syncCfg=loadSyncCfg();
/* v433：首次迁移时先推新组合，避免尚未上传的本地迁移与旧云端内容触发假冲突。
   推送成功后 dirty 会被清掉，再移除一次性标记；失败则保留标记，下次联网继续推。 */
var coreAutoPullBase=autoPull;
autoPull=function(){
  /* v441/v442：迁移短路只在"确实还有迁移数据没推上去"时成立。
     ① 没有待推键 → 清标记并走真拉取（否则这台设备永远看不到别的设备/云端的新数据）；
     ② 有未解决冲突 → 也必须让路，否则冲突弹窗弹不出来、409 会一直循环。 */
  if(readRaw(KEYS.coreMigrationV4)==='1'){
    var _mst=loadSyncState();
    if(!pendingDirtyKeys(_mst,SYNC_KEYS).length){try{removeKey(KEYS.coreMigrationV4)}catch(e){logSwallowed('coreMigrationFlag',e)}return coreAutoPullBase.apply(this,arguments)}
    if(!(_mst.pendingConflicts||[]).length){autoPush();return}
  }
  return coreAutoPullBase.apply(this,arguments);
};
var coreSyncPushBase=syncPushImpl;
syncPushImpl=function(data){
  return coreSyncPushBase(data).then(function(result){
    try{
      var st=loadSyncState(),keys=['trades','cashBalance','cashLog','state','watchlist','prices'];
      if(readRaw(KEYS.coreMigrationV4)==='1'&&keys.every(function(key){return !st.dirty[key]}))removeKey(KEYS.coreMigrationV4);
    }catch(e){logSwallowed('coreMigrationPush',e)}
    return result;
  });
};
/* token 退役：登录后就用自己这台的站点同步，不需要再填任何东西 */
if(!syncCfg.url){syncCfg.url=location.origin;try{saveSyncCfg()}catch(e){logSwallowed("defaultSyncCfg",e)}}function loadSyncCfg(){return parseSyncConfig(readRaw(SYNC_KEY))}function saveSyncCfg(){try{LS.setItem(SYNC_KEY,JSON.stringify(syncCfg))}catch(e){console.error("保存同步配置失败:",e)}}/* v316：同步请求硬超时 —— 网络黑洞时（VPN 掉线 / SNI 被拦）fetch 可能永远不返回，
   没有超时的话状态条就永远等不到结局，"连不上"会被翻译成一直"正在下载"。
   15 秒足够慢网络跑完，超时按失败处理（AbortError 由包装层翻译成人话）。 */
function syncFetch(method,body,suffix){var base=syncCfg.url||location.origin;var headers={'Content-Type':'application/json'};if(syncCfg.token)headers['X-Auth-Token']=syncCfg.token;var ctrl=null;try{ctrl=new AbortController()}catch(e){logSwallowed("syncFetch",e)}var opts={method:method,headers:headers,body:body?JSON.stringify(body):undefined};var timer=0;if(ctrl){opts.signal=ctrl.signal;timer=setTimeout(function(){try{ctrl.abort()}catch(e){logSwallowed("syncFetch",e)}},SYNC_TIMEOUT_MS)}var stopTimer=function(){if(timer){clearTimeout(timer);timer=0}};return fetch(base.replace(/\/$/,'')+'/api/sync'+(suffix||''),opts).then(function(r){if(!r.ok)return r.json().then(function(body){var err=new Error(body.error||('HTTP '+r.status));err.status=r.status;err.body=body;throw err});return r.json()}).then(function(v){stopTimer();return v},function(e){stopTimer();throw e})}
function syncPush(){var data=buildPushData(false);syncFetch('POST',data).then(function(r){Object.keys(data).forEach(function(k){if(SYNC_KEYS.indexOf(k)>=0){clearDirty(k);setCloudTs(k,(r.ts||Date.now()))}});var el=document.getElementById('syncStatus');el.textContent='已上传 '+new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'});el.style.color='var(--accent)';showToast('已上传到云端','ok')}).catch(function(e){var el=document.getElementById('syncStatus');el.textContent='失败: '+e.message;el.style.color='var(--red)';if(e&&e.status===409){healPushConflict(data)}else{showToast('同步失败: '+e.message,'err')}})}function syncPull(){var ss=loadSyncState();var dirtyN=SYNC_KEYS.filter(function(k){return ss.dirty[k]}).length;if(dirtyN>0){if(!confirm('本地有 '+dirtyN+' 项未同步改动会被云端覆盖,确定?'))return}syncFetch('GET').then(function(r){if(!r.data)throw new Error('空响应');SYNC_KEYS.forEach(function(k){if(r.data[k]!==undefined&&r.data[k]!==null)applyCloudVal(k,r.data[k])});if(r.data.prices){var lp=readPriceCache();var pm=mergePullPrices({cloud:r.data.prices,cache:lp,live:liveQuoteData});if(pm.changed){for(var pk in pm.patch)lp[pk]=pm.patch[pk];try{LS.setItem(PRICE_KEY,JSON.stringify(lp))}catch(e){logSwallowed("autoPull:prices",e)}for(var pv in pm.livePrices)livePrices[pv]=pm.livePrices[pv]}}SYNC_KEYS.forEach(function(k){clearDirty(k)});showToast('已从云端同步,刷新中...','ok');setTimeout(function(){location.reload()},600)}).catch(function(e){var el=document.getElementById('syncStatus');el.textContent='失败: '+e.message;el.style.color='var(--red)';showToast('同步失败: '+e.message,'err')})}document.getElementById('btnSyncPush').addEventListener('click',syncPush);document.getElementById('btnSyncPull').addEventListener('click',syncPull);


var syncFetchWithoutHealth=syncFetch;
syncFetch=function(method,body,suffix){var ms=document.getElementById('msSyncText'),host=ms&&ms.closest('.ms-sync');var clearSpin=function(){if(host)host.classList.remove('is-syncing')};if(host)host.classList.add('is-syncing');if(typeof navigator!=='undefined'&&navigator.onLine===false){setSyncBar('err','当前离线 · 数据已存本机')}else{setSyncBar('busy',method==='GET'?'正在下载…':'正在上传…')};var spinTimer=setTimeout(clearSpin,12000);/* v316：删掉 v314 的 20 秒 stall 兜底。它只改文案、不结束状态，而 busy 态的自动收起是 0 ——
   于是"连不上云端"被翻译成一条永久挂在屏幕上的提示。底层已有 15 秒硬超时，兜底不再需要。 */var done=function(){clearTimeout(spinTimer);clearSpin()};try{return syncFetchWithoutHealth(method,body,suffix).then(function(result){if(method!=='GET'&&result&&result.ts&&body){try{Object.keys(body).forEach(function(k){if(k!=='__expectedVersions')setCloudTs(k,result.ts)})}catch(e){logSwallowed("syncPull",e)}}setSyncBar('ok','已同步 '+syncClockText());done();recordSyncSuccess(method==='GET'?'pull':'push',Date.now());return result}).catch(function(error){done();if(error&&console&&console.warn)console.warn('[sync]',error.message);/* v316：把"连不上"和"云端拒绝"分开说。超时/离线都指向网络，用户能自己处理；其它才是真的同步失败。 */var offline=(typeof navigator!=='undefined'&&navigator.onLine===false);var failText=syncFailureText(error,offline);if(error&&error.status===409){setSyncBar('busy','正在核对…')}else{setSyncBar('err',failText)};recordSyncFailure(Date.now(),error&&error.message);throw error})}catch(e){done();throw e}};
/* 令牌输入框已移除，这里不再监听 */
/* v242：数据健康整块可点 → 直达同步设置（原来要经过 设置 → 云端同步 → 连接配置 三层） */
/* v242：数据健康整块可点 → 直达同步设置（DOM 细节在 sync-view.js） */
bindHealthJump({doc:document,win:window,desktopOpen:function(){try{openMobileSettings()}catch(e){logSwallowed("initHealthJump",e)}try{openAdvancedSettings('sync')}catch(e){logSwallowed("initHealthJump",e)}}});





// ---- Schwab CSV parser ----


/* ===== CSV 导入 ===== */




function parseSchwabCSV(text){
  var parsed=parseSchwabCSVIn(text,{symbols:ETF_SYMS,existingTrades:trades});
  parsed.rows.forEach(function(r){r.id=tradeIdCounter++;trades.push(r)});
  return {imported:parsed.imported,skipped:parsed.skipped};
}





function doCSVImport(file){


  var reader=new FileReader();


  reader.onload=function(){


    try{


      var res=parseSchwabCSV(reader.result);
      /* v319：被跳过的行要说清楚（标的不在核心仓 / 价格无效 / 与已有记录重复…），
         以前只报"已导入 N 笔"，用户根本不知道有行没进来 */
      var skippedText=csvSkipSummary(res.skipped);


      if(res.imported>0){


        trades.sort(function(a,b){return String(a.date).localeCompare(String(b.date))});


        saveTrades();initTradeIds();updatePortfolio();updateSidebar();updateSidebarPrices();


        showToast('已导入 '+res.imported+' 笔交易'+(skippedText?'（'+skippedText+'）':''),'ok');


      }else showToast(skippedText?('没有可导入的交易（'+skippedText+'）'):'未识别有效交易，需 Schwab CSV 格式','err');


    }catch(e){showToast('解析失败: '+e.message,'err')}


  };


  reader.readAsText(file);


}





// Drag & drop


(function(){


  var overlay=document.getElementById('dropOverlay');


  var dragCount=0;


  document.body.addEventListener('dragenter',function(e){e.preventDefault();dragCount++;if(overlay)overlay.classList.add('show')});


  document.body.addEventListener('dragleave',function(e){dragCount--;if(dragCount<=0&&overlay)overlay.classList.remove('show')});


  document.body.addEventListener('dragover',function(e){e.preventDefault()});


  document.body.addEventListener('drop',function(e){e.preventDefault();dragCount=0;if(overlay)overlay.classList.remove('show');


    var f=e.dataTransfer.files[0];if(f&&f.name.endsWith('.csv'))doCSVImport(f);else if(f)showToast('仅支持 .csv 文件','err')});


/* ===== 初始化 & 事件绑定 ===== */


})();





/* ===== 现金修正与股息 ===== */
/* v319：负数修正是"往回改"的非常规操作，先二次确认（会修成负数时再明确警告一次）——
   以前只挡了 v===0，填负数就能把可用现金直接改成负数，总资产跟着变负而且毫无提示 */
function applyCashCorrection(v){var dt=cashEntryDate();cashBalance+=v;saveCash();pushCashLogEntry({id:Date.now(),date:dt,time:new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}),type:v>0?"修正+":"修正-",amount:v});document.getElementById("hmCorrectAmt").value="";addActivity("现金修正 "+fmtFull(v)+(dt!==localDate()?" · "+dt:""));updateSidebar();updateHoldCash();renderCashLog()}
try{document.getElementById("hmCorrect").addEventListener("click",function(){var v=parseFloat(document.getElementById("hmCorrectAmt").value)||0;if(v===0)return formError("请输入修正金额","hmCorrectAmt");var plan=cashCorrectionPlan(cashBalance,v);if(!plan.needsConfirm)return applyCashCorrection(v);showApproval({title:"确认减少现金",message:"现金修正填了负数，会把可用现金从 "+fmtFull(cashBalance)+" 改成 "+fmtFull(plan.next)+"。"+(plan.willGoNegative?"\n\n⚠️ 修正后可用现金为负数，总资产也会跟着变成负数。":""),confirmText:"确认修正",onConfirm:function(){applyCashCorrection(v)}})})}catch(e){logSwallowed("cashEntry",e)}
try{document.getElementById("hmDividend").addEventListener("click",function(){var s=document.getElementById("divSym").value;var v=parseFloat(document.getElementById("divAmt").value)||0;if(!s)return formError("请选择股息标的","divSym");if(v===0)return formError("请输入股息金额","divAmt");var dt=cashEntryDate();cashBalance+=v;saveCash();pushCashLogEntry({id:Date.now(),date:dt,time:new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}),type:"股息+"+s,amount:v});document.getElementById("divAmt").value="";addActivity("股息收入 "+s+" "+fmtFull(v)+(dt!==localDate()?" · "+dt:""));updateSidebar();updateHoldCash();renderCashLog()})}catch(e){logSwallowed("cashEntry",e)}

/* range=max 是历史数据：同一个标的只请求一次，年初/年末两个口径共用（原先一次开屏要打 6 次） */
var maxPriceReq={};
function fetchMaxData(sym){var k=String(sym),cached=maxPriceReq[k];if(cached&&cached.promise&&Date.now()-cached.at<30*60*1000)return cached.promise;/* v442：失败不再永久缓存 —— 一次超时会让月度收益/资产曲线/年度归因空到刷新页面。失败下次调用自动重试，成功缓存 30 分钟后过期重取。 */var entry={at:Date.now(),promise:null};entry.promise=fetchWithTimeout("/api/price?symbol="+encodeURIComponent(PRICE_SYMBOLS[sym]||sym)+"&range=max").then(function(r){if(!r.ok)throw new Error("HTTP "+r.status);return r.json()}).catch(function(){maxPriceReq[k]=null;return null});maxPriceReq[k]=entry;return entry.promise}
var trendPriceReq={};function fetchTrendData(sym,force){var k=String(sym),cached=trendPriceReq[k];if(!force&&cached&&Date.now()-cached.at<5*60*1000)return cached.promise;var p=fetchWithTimeout('/api/price?symbol='+encodeURIComponent(PRICE_SYMBOLS[sym]||sym)+'&range=3y').then(function(r){if(!r.ok)throw new Error('HTTP '+r.status);return r.json()}).catch(function(){return null});trendPriceReq[k]={at:Date.now(),promise:p};return p}
function fetchYearStartPrice(sym,year){return fetchMaxData(sym).then(function(d){if(!d||!d.ok||!d.data||!d.data.chart||!d.data.chart.result||!d.data.chart.result[0])return null;var r=d.data.chart.result[0],quote=r.indicators&&r.indicators.quote&&r.indicators.quote[0];return firstCloseInYear(r.timestamp||[],quote&&quote.close||[],year)}).catch(function(){return null})}
function fetchYearEndPrice(sym,year){ if(Number(year)===Number(marketDate().slice(0,4))&&Number(livePrices[sym])>0) return Promise.resolve(Number(livePrices[sym])); return fetchMaxData(sym).then(function(d){if(!d||!d.ok||!d.data||!d.data.chart||!d.data.chart.result||!d.data.chart.result[0])return null;var r=d.data.chart.result[0],quote=r.indicators&&r.indicators.quote&&r.indicators.quote[0];return lastCloseInYear(r.timestamp||[],quote&&quote.close||[],year)}).catch(function(){return null})}
function calcAttribution(year){var yS=year+'-01-01',yE=year+'-12-31';
  /* 年初/年末的持仓、现金、买入/卖出累计全部走共享快照 portfolioStateAt() —— 不再自己算一套。
     （以前这里独立实现了一遍资产口径，改动时容易只改一处，正是"同一个数两处算"的典型。） */
  var sSnap=portfolioStateAt({trades:trades,cashLog:cashLog,end:(Number(year)-1)+'-12-31'});
  var eSnap=portfolioStateAt({trades:trades,cashLog:cashLog,end:yE});
  var ss=sSnap.shares,es=eSnap.shares,sCash=sSnap.cash,eCash=eSnap.cash,sBuy=sSnap.buy,sSell=sSnap.sell,eBuy=eSnap.buy,eSell=eSnap.sell;
  /* v442：卖出所得要单独记账。只扣买入会让"当年卖出"的标的算出巨额负增值，余额全被甩到"其他"里。 */
  var ac={},as={};ETF_SYMS.forEach(function(s){ac[s]=0;as[s]=0});
  trades.forEach(function(t){if(t.date>=yS&&t.date<=yE&&ac[t.symbol]!==undefined){if(t.shares>0)ac[t.symbol]+=t.shares*t.price;else if(t.shares<0)as[t.symbol]+=Math.abs(t.shares)*t.price}});
  var div=0,nd=0;
  cashLog.forEach(function(l){if(l.date>=yS&&l.date<=yE){if(l.type&&l.type.indexOf('入金')>=0)nd+=l.amount||0;if(l.type&&l.type.indexOf('出金')>=0)nd-=Math.abs(l.amount||0);/* 「修正」是记账调整（补记/改错），按资本变动算，不能算成收益 —— 与 monthlyPnl、首页累计收益三处口径必须一致 */if(l.type&&l.type.indexOf('修正')>=0)nd+=Number(l.amount)||0;if(l.type&&l.type.indexOf('股息')>=0)div+=l.amount||0}});
  Promise.all(ETF_SYMS.map(function(s){return Promise.all([fetchYearStartPrice(s,year),fetchYearEndPrice(s,year)])})).then(function(pairs){var ps={},pe={};var _unavail=false;ETF_SYMS.forEach(function(s,i){ps[s]=pairs[i][0];pe[s]=pairs[i][1];if(ps[s]===null||pe[s]===null)_unavail=true});var sA=0,eA=eCash+eSell-eBuy,cg={};ETF_SYMS.forEach(function(s){var sp=ps[s]||0,ep=pe[s]||0;sA+=(ss[s]||0)*sp;eA+=(es[s]||0)*ep;cg[s]=((es[s]||0)*ep)-((ss[s]||0)*sp)-ac[s]+as[s]});sA+=sCash+sSell-sBuy;var tg=eA-sA-nd;var ot=tg-ETF_SYMS.reduce(function(s,sym){return s+cg[sym]},0)-div;renderAttribution({year:year,totalGain:tg,startAssets:sA,endAssets:eA,netDep:nd,capGains:cg,dividend:div,other:ot,unavail:_unavail})})}
/* v442：年度归因要能在"数据到位之后"重算 —— 启动时的 2 秒定时器如果早于云端拉取，面板会一直停在 0。 */function refreshAttribution(){try{var ay=document.getElementById('attrYear');if(ay&&ay.value)calcAttribution(ay.value)}catch(e){logSwallowed('refreshAttribution',e)}}
function renderAttribution(r){lastAttribution=r;var el=document.getElementById('attrSummary');if(el){el.innerHTML=(r.unavail?'<span style="color:var(--orange)">⚠️ 价格数据不可用，结果可能不准确</span><br>':'')+'<strong style="color:'+(r.totalGain>=0?'var(--accent)':'var(--red)')+'">总收益 '+fmtFull(r.totalGain)+'</strong>'}var ch=document.getElementById('attrChart');if(ch){var items=ETF_SYMS.map(function(sym){return {label:sym+' 增值',val:r.capGains&&r.capGains[sym]}});items.push({label:'股息',val:r.dividend},{label:'其他',val:r.other});var mx=Math.max.apply(null,items.map(function(i){return Math.abs(i.val)}))||1;ch.innerHTML=items.map(function(it){var w=Math.abs(it.val)/mx*100;var pos=it.val>=0;var pctTxt=(r.totalGain!==0&&isFinite(it.val))?((it.val/r.totalGain*100).toFixed(0)+'%'):'';return '<div class="attribution-row"><div class="attribution-row-head"><span>'+it.label+'</span><span class="attr-val '+(pos?'pos':'neg')+'">'+(pos?'+':'')+fmtFull(it.val)+(pctTxt?'<em class="attr-pct">'+pctTxt+'</em>':'')+'</span></div><div class="attribution-bar"><i style="width:'+w+'%;background:'+(pos?'var(--ok)':'var(--red)')+'"></i></div></div>'}).join('')}var det=document.getElementById('attrDetail');if(det){det.innerHTML='年初 '+fmtFull(r.startAssets)+' → 年末 '+fmtFull(r.endAssets)+'<span class="ui-sep" aria-hidden="true"></span>净入金 '+fmtFull(r.netDep)}}
try{var ay=document.getElementById('attrYear');if(ay){ay.addEventListener('change',function(){calcAttribution(this.value)});var cy=new Date().getFullYear();var ey=9999;cashLog.forEach(function(l){if(l.type&&l.type.indexOf('入金')>=0&&l.date){var y=parseInt(l.date.slice(0,4));if(y<ey)ey=y}});if(ey===9999){cashLog.forEach(function(l){if(l.date){var y=parseInt(l.date.slice(0,4));if(y<ey)ey=y}});trades.forEach(function(t){if(t.date){var y=parseInt(t.date.slice(0,4));if(y<ey)ey=y}})}if(ey===9999)ey=cy;var opts='';for(var y=cy;y>=ey;y--){opts+='<option value="'+y+'">'+y+'</option>'}ay.innerHTML=opts;ay.value=String(cy);setTimeout(function(){calcAttribution(String(cy))},2000)}}catch(e){logSwallowed("renderAttribution",e)}

/* ===== v443：每日收益日历 =====
   数据复用趋势图的 3 年日线（5 分钟缓存），不新增接口：
   当日盈亏 = Σ 当日开盘前持仓 × (当日收盘 - 上一个交易日收盘)。现金不产生盈亏。 */
var dailyPnlTimer=null,dailyPnlCache={at:0,days:null,key:''};
function dailyPnlSignature(){return trades.length+'|'+cashLog.length+'|'+currencyCode()}
function computeDailyPnlFromSeries(seriesBySym){
  var dates=Object.keys(seriesBySym[ETF_SYMS[0]]||{}).sort(),sorted=trades.slice().sort(function(a,b){return String(a.date).localeCompare(String(b.date))});
  var ptr=0,held={},prevClose={},out=[];
  ETF_SYMS.forEach(function(s){held[s]=0});
  for(var i=0;i<dates.length;i+=1){
    var d=dates[i];
    while(ptr<sorted.length&&String(sorted[ptr].date)<d){var t=sorted[ptr];if(held[t.symbol]!==undefined)held[t.symbol]+=Number(t.shares)||0;ptr+=1}
    var pnl=0,base=0,ok=false,bySym={};
    ETF_SYMS.forEach(function(s){
      var c=Number((seriesBySym[s]||{})[d]),pc=prevClose[s];
      if(c>0){if(pc>0&&held[s]>0){var _c2=held[s]*(c-pc);pnl+=_c2;bySym[s]=_c2;base+=held[s]*pc;ok=true}prevClose[s]=c}
    });
    out.push({date:d,pnl:ok?pnl:null,pct:ok&&base>0?pnl/base*100:null,bySym:ok?bySym:null});
  }
  return out;
}
var dailyPnlMonth='',dailyPnlPick='';
function dailyPnlLevel(pnl,maxAbs){var r=maxAbs>0?Math.abs(pnl)/maxAbs:0,lv=r<=0.25?1:r<=0.5?2:r<=0.75?3:4;return (pnl>=0?'u':'d')+lv}
function dailyAmt(n){var a=Math.abs(n),s=a>=1e6?(a/1e6).toFixed(1)+'M':a>=1e3?(a/1e3).toFixed(1)+'K':String(Math.round(a));return (n>=0?'+':'-')+currencySymbol()+s}
function fmtSignedMoney(n){return (n>=0?'+':'-')+fmtFull(Math.abs(n)).replace(/^[+-]/,'')}
/* 券商风格月历：7 列（周一起），格子里放日期数字，颜色深浅表示当天盈亏。 */
function renderDailyPnl(){
  var grid=document.getElementById('dailyPnlGrid'),meta=document.getElementById('dailyPnlMeta'),monthEl=document.getElementById('dailyPnlMonth');
  if(!grid)return;
  var days=(dailyPnlCache.days||[]).filter(function(x){return x.pnl!==null});
  if(!days.length){grid.innerHTML='<div class="ds-empty ds-empty-compact" style="grid-column:1/-1"><span class="ds-empty-title">数据不足</span><span class="ds-empty-hint">需要至少两个交易日的行情才能算每日收益</span></div>';if(meta)meta.textContent='';return}
  var byDate={};days.forEach(function(x){byDate[x.date]=x});
  var firstYm=days[0].date.slice(0,7),lastYm=days[days.length-1].date.slice(0,7);
  if(!dailyPnlMonth||dailyPnlMonth<firstYm||dailyPnlMonth>lastYm)dailyPnlMonth=lastYm;
  var y=Number(dailyPnlMonth.slice(0,4)),m=Number(dailyPnlMonth.slice(5,7));
  if(monthEl)monthEl.textContent=y+'年'+m+'月';
  var prevBtn=document.getElementById('dailyPnlPrev'),nextBtn=document.getElementById('dailyPnlNext');
  if(prevBtn)prevBtn.disabled=dailyPnlMonth<=firstYm;
  if(nextBtn)nextBtn.disabled=dailyPnlMonth>=lastYm;
  var lead=(new Date(y,m-1,1).getDay()+6)%7,total=new Date(y,m,0).getDate(),cells=[],maxAbs=0,monthSum=0,wins=0,n=0,i;
  for(i=1;i<=total;i+=1){var ds=dailyPnlMonth+'-'+String(i).padStart(2,'0'),rec=byDate[ds];if(rec){maxAbs=Math.max(maxAbs,Math.abs(rec.pnl));monthSum+=rec.pnl;n+=1;if(rec.pnl>0)wins+=1}}
  var today=marketDate();
  for(i=0;i<lead;i+=1)cells.push('<span class="daily-pnl-cell is-blank" aria-hidden="true"></span>');
  for(i=1;i<=total;i+=1){
    var d=dailyPnlMonth+'-'+String(i).padStart(2,'0'),r=byDate[d];
    var cls='daily-pnl-cell'+(d===today?' is-today':'')+(d===dailyPnlPick?' is-picked':'')+(r?'':' is-empty');
    var lv=r?dailyPnlLevel(r.pnl,maxAbs):'';
    var tip=r?(d+' · '+fmtSignedMoney(r.pnl)+(r.pct==null?'':'（'+(r.pct>=0?'+':'')+r.pct.toFixed(2)+'%）')):(d+' · 无行情');
    cells.push('<button type=\"button\" class=\"'+cls+'\" data-date=\"'+d+'\"'+(lv?' data-lv=\"'+lv+'\"':'')+' title=\"'+tip+'\" aria-label=\"'+tip+'\"><span class=\"dp-day\">'+i+'</span>'+(r?'<span class=\"dp-amt\">'+dailyAmt(r.pnl)+'</span>':'')+'</button>');
  }
  grid.innerHTML=cells.join('');
  try{ if(window.__renderContrib) window.__renderContrib(); }catch(e){ logSwallowed('renderContrib',e); }
  if(meta){
    var pick=dailyPnlPick&&byDate[dailyPnlPick]?byDate[dailyPnlPick]:null;
    meta.innerHTML='<span>本月 <b class="'+(monthSum>=0?'pnl-pos':'pnl-neg')+'">'+fmtSignedMoney(monthSum)+'</b></span><span class="ui-sep" aria-hidden="true"></span><span>胜率 <b>'+Math.round(wins/Math.max(1,n)*100)+'%</b></span><span class="ui-sep" aria-hidden="true"></span><span>交易 '+n+' 天</span>'+(pick?'<span class="daily-pnl-pick">'+pick.date.slice(5).replace('-','/')+' <b class="'+(pick.pnl>=0?'pnl-pos':'pnl-neg')+'">'+fmtSignedMoney(pick.pnl)+'</b></span>':'<span class="daily-pnl-pick">点一天看明细</span>');
  }
}
function loadDailyPnl(){
  /* v443：只有日历真的可见时才去拉 3 年日线，别跟资产曲线抢启动带宽 */
  var _grid=document.getElementById('dailyPnlGrid');
  if(!_grid||!_grid.offsetParent)return Promise.resolve(null);
  var sig=dailyPnlSignature();
  if(dailyPnlCache.days&&dailyPnlCache.key===sig&&Date.now()-dailyPnlCache.at<5*60*1000){renderDailyPnl();return Promise.resolve(dailyPnlCache.days)}
  return Promise.all(ETF_SYMS.map(function(s){return fetchTrendData(s).catch(function(){return null})})).then(function(packs){
    var seriesBySym={};
    packs.forEach(function(j,idx){
      var sym=ETF_SYMS[idx],res=j&&j.data&&j.data.chart&&j.data.chart.result&&j.data.chart.result[0];
      if(!res)return;
      var ts=res.timestamp||[],q=(res.indicators&&res.indicators.quote&&res.indicators.quote[0])||{},closes=q.close||[],map={};
      for(var k=0;k<ts.length;k+=1){var c=Number(closes[k]);if(!(c>0))continue;map[marketDate(new Date(ts[k]*1000))]=c}
      seriesBySym[sym]=map;
    });
    dailyPnlCache={at:Date.now(),days:computeDailyPnlFromSeries(seriesBySym),key:sig};
    renderDailyPnl();return dailyPnlCache.days;
  }).catch(function(e){logSwallowed('loadDailyPnl',e)});
}
function scheduleDailyPnl(delay){try{clearTimeout(dailyPnlTimer)}catch(e){logSwallowed('scheduleDailyPnl',e)}dailyPnlTimer=setTimeout(loadDailyPnl,delay===undefined?600:delay)}
document.addEventListener('click',function(e){try{var c=e.target&&e.target.closest?e.target.closest('.daily-pnl-cell[data-date]'):null;if(!c)return;dailyPnlPick=c.getAttribute('data-date');renderDailyPnl()}catch(err){logSwallowed('dailyPnlPick',err)}});
(function initDailyPnlNav(){try{var pb=document.getElementById('dailyPnlPrev'),nb=document.getElementById('dailyPnlNext');if(!pb||!nb)return;pb.addEventListener('click',function(){shiftDailyPnlMonth(-1)});nb.addEventListener('click',function(){shiftDailyPnlMonth(1)})}catch(e){logSwallowed('initDailyPnlNav',e)}})();
function shiftDailyPnlMonth(delta){if(!dailyPnlMonth)return;var y=Number(dailyPnlMonth.slice(0,4)),m=Number(dailyPnlMonth.slice(5,7))+delta;if(m<1){m=12;y-=1}if(m>12){m=1;y+=1}dailyPnlMonth=y+'-'+String(m).padStart(2,'0');renderDailyPnl()}
/* ===== 市场趋势 =====
   保留原趋势图能力，但它只描述市场和均线，不关联任何交易操作。 */
var MARKET_SYMBOLS=CORE_SYMBOLS.slice();
var REGIME_TTL_MS=6*60*60*1000;
var REGIME_RETRY_MS=5*60*1000;
var regimeBySym={};
var regimeStatus={loading:false,loadedAt:0,error:''};
var marketSymbol=CORE_SYMBOLS[0];
var trendRange='1y';
async function fetchMarketRegime(sym,force){
  try{
    var j=await fetchTrendData(sym,force);
    if(!j||!j.ok)return{ok:false,error:(j&&j.error)||'payload'};
    var granularity=chartDataGranularity(j);
    if(granularity!=='1d')return{ok:false,error:'趋势数据不是日线（'+(granularity||'未知粒度')+'）'};
    var info=regimeFromChartPayload(j);
    if(!info||info.regime==='unknown')return{ok:false,error:'日线不足 200 个交易日',info:info};
    return{ok:true,info:info};
  }catch(e){return{ok:false,error:(e&&e.message)||'failed'}}
}
function renderMarketTrend(){
  var info=regimeBySym[marketSymbol];
  var loading=regimeStatus.loading||(!info&&!regimeStatus.error);
  try{renderMarketRegime(document,marketSymbol,info,{loading:loading,error:regimeStatus.error})}
  catch(e){logSwallowed("renderMarketRegime",e)}
  try{renderTrendChart(document,info,marketSymbol,MARKET_SYMBOLS,trendRange,{loading:loading,error:regimeStatus.error})}
  catch(e){logSwallowed("renderTrendChart",e)}
  try{renderDashboardSignal()}catch(e){logSwallowed("renderDashboardSignal:trend",e)}
}
window.__renderMarketTrend=renderMarketTrend;
async function refreshMarketTrend(force){
  if(regimeStatus.loading)return;
  var hasAny=MARKET_SYMBOLS.some(function(sym){return !!regimeBySym[sym]});
  var ttl=regimeStatus.error?REGIME_RETRY_MS:REGIME_TTL_MS;
  if(!force&&hasAny&&Date.now()-regimeStatus.loadedAt<ttl)return;
  regimeStatus.loading=true;regimeStatus.error='';
  renderMarketTrend();
  var results=await Promise.all(MARKET_SYMBOLS.map(function(sym){return fetchMarketRegime(sym,force)}));
  var errs=[];
  MARKET_SYMBOLS.forEach(function(sym,i){
    var res=results[i]||{};
    if(res.info)regimeBySym[sym]=res.info;
    if(!res.ok)errs.push(sym+': '+(res.error||'failed'));
  });
  regimeStatus.loading=false;
  regimeStatus.loadedAt=Date.now();
  regimeStatus.error=errs.join(' | ');
  renderMarketTrend();
}
function bindMarketTrendControls(){
  var trendTabs=document.getElementById('trendTabs');
  if(trendTabs)trendTabs.addEventListener('click',function(e){
    var b=e.target.closest('[data-trendtab]');if(!b)return;
    marketSymbol=b.dataset.trendtab;
    renderMarketTrend();
    refreshMarketTrend(false);
    haptic('light');
  });
  var trendChart=document.getElementById('trendChart');
  if(trendChart)trendChart.addEventListener('click',function(e){
    var b=e.target.closest('[data-trendrange]');if(!b)return;
    trendRange=b.dataset.trendrange;
    renderMarketTrend();
    haptic('light');
  });
}
(function initMarketTrend(){
  var run=function(){
    bindMarketTrendControls();
  };
  if(document.readyState==='complete')run();else document.addEventListener('DOMContentLoaded',run);
})();

/* ===== v370：主屏图标角标 =====
   所有提醒以前只在"打开 App"那一刻可见（sw.js 没有 push、前端也没接任何通知能力）。
   角标解决"打开了、忘了看铃铛"；"一整天没打开"要靠服务端定时推送，那是另案。
   开关存本机（按账号分区，和"自动备份"同一个做法），权限在用户手势里申请。 */
var alertBadgeOn=readRaw('alertBadge')==='1';
function syncAppBadge(list){try{if(!alertBadgeOn)return;applyAppBadge(navigator,badgeCountOf(list||getCurrentAlerts()))}catch(e){logSwallowed("syncAppBadge",e)}}
function bindAlertBadgeToggle(){
  var cb=document.getElementById('cbAlertBadge');if(!cb)return;
  var note=document.getElementById('alertBadgeNote');
  var setNote=function(text){if(note)note.textContent=text};
  var supported=badgeSupported(navigator);
  /* 不支持的设备（Safari 标签页 / 还没添加到主屏）直接把开关禁掉，别让人点一个假开关 */
  if(!supported){cb.disabled=true;cb.checked=false;setNote('此设备不支持角标（iPhone 上需先「添加到主屏幕」再打开）');return}
  cb.checked=!!alertBadgeOn;
  if(alertBadgeOn)setNote('已开启 · 只有"需要动手"的提醒才显示数字');
  cb.addEventListener('change',function(){
    var el=this;
    if(!el.checked){alertBadgeOn=false;LS.setItem('alertBadge','0');applyAppBadge(navigator,0);setNote('已关闭');return}
    var settle=function(state){
      if(state==='granted'){alertBadgeOn=true;LS.setItem('alertBadge','1');setNote('已开启 · 只有"需要动手"的提醒才显示数字');updateAlerts();return}
      alertBadgeOn=false;LS.setItem('alertBadge','0');el.checked=false;
      setNote(state==='denied'?'系统没有允许通知，角标显示不了（可在系统设置里重新允许）':'此设备不支持角标（iPhone 上需先「添加到主屏幕」再打开）');
    };
    var N=window.Notification;
    if(!N||typeof N.requestPermission!=='function'){settle('unsupported');return}
    try{var r=N.requestPermission();if(r&&typeof r.then==='function')r.then(settle,function(){settle('unsupported')});else settle(String(r))}catch(e){settle('unsupported')}
  });
}
function refreshTradeAffordability(){var sh=document.getElementById('tfShares'),pr=document.getElementById('tfPrice');if(!sh||!pr)return;var s=parseFloat(sh.value),p=parseFloat(pr.value);if(!s||!p||s<=0||p<=0){sh.style.borderColor='';sh.title='';return}var cost=s*p,avail=getNetCash();if(cost>avail){sh.style.borderColor='var(--red)';sh.title='需要 '+fmtFull(cost)+' ，可用 '+fmtFull(avail)}else{sh.style.borderColor='';sh.title=''}}
(function(){var sh=document.getElementById('tfShares'),pr=document.getElementById('tfPrice');if(sh)sh.addEventListener('input',refreshTradeAffordability);if(pr)pr.addEventListener('input',refreshTradeAffordability)})();
function qaToggle(){var s=document.getElementById('qaSheet');if(s.classList.contains('open'))qaClose();else{s.classList.add('open');markAlertsSeen(alertSignature(getCurrentAlerts()||[]));updateBellBadge(getCurrentAlerts()||[]);}}
function qaClose(){var s=document.getElementById('qaSheet');if(!s)return;var p=s.querySelector('.qa-panel');if(p)p.style.transform='';s.classList.remove('open')}
/* v308 方案B：买卖录入 / 现金管理各自进底部弹层（表单内容原地搬，未改任何字段与逻辑） */function sheetOpen(id){var s=document.getElementById(id);if(!s)return;var p=s.querySelector(".qa-panel");if(p){p.style.animation="none";p.style.transform="translateY(0)"}s.classList.add("open")}function sheetClose(id){var s=document.getElementById(id);if(!s)return;var p=s.querySelector(".qa-panel");if(p){p.style.animation="";p.style.transform=""}s.classList.remove("open")}/* ===== 底部弹层：复用 enableSheetDrag，给四种弹层都接上（原来只接了快捷操作） ===== */
var holdRowsCache=[];
var lastAttribution=null;
/* ===== 统一详情弹层：所有详情/确认都用 #detailSheet ===== */
function closeDetail(){ sheetClose('detailSheet'); }
function fmtSepHtml(str){return escapeHtml(String(str||'')).replace(/\s*·\s*/g,'<span class="ui-sep" aria-hidden="true"></span>')}
function openDetail(cfg){
  var c=cfg||{};
  var t=document.getElementById('dtTitle'); if(t) t.textContent=c.title||'详情';
  var k=document.getElementById('dtKicker'); if(k) k.innerHTML=fmtSepHtml(c.kicker);
  var b=document.getElementById('dtBig'); if(b){ b.textContent=c.big||'—'; b.className='td-big '+(c.tone||''); }
  var m=document.getElementById('dtMeta'); if(m) m.innerHTML=fmtSepHtml(c.meta);
  var host=document.getElementById('dtRows');
  if(host){ host.innerHTML=(c.rows||[]).map(function(row){
    var dot=row[3]?('<i class="td-dot" style="background:'+row[3]+'" aria-hidden="true"></i>'):'';
    return '<div class="td-row"><span>'+dot+escapeHtml(String(row[0]))+'</span><b class="'+(row[2]||'')+'">'+escapeHtml(String(row[1]))+'</b></div>';
  }).join(''); }
  var acts=document.getElementById('dtActions');
  if(acts){
    acts.innerHTML='';
    var list=(c.actions&&c.actions.length)?c.actions:[{label:'完成',kind:'primary',onClick:closeDetail}];
    list.forEach(function(a){
      var btn=document.createElement('button');
      btn.type='button';
      btn.className='btn '+(a.kind==='ghost'?'td-btn-cancel':'btn-pri td-btn-ok');
      btn.textContent=a.label;
      btn.addEventListener('click', function(){ try{ (a.onClick||closeDetail)(); }catch(err){ logSwallowed('detailAction',err); } });
      acts.appendChild(btn);
    });
  }
  sheetOpen('detailSheet');
}
/* ===== 贡献榜：本月按日历分标的累加；今年用年度归因的 capGains ===== */
var contribRange='m';
function contribData(range){
  var out={}, label='';
  ETF_SYMS.forEach(function(s){ out[s]=0; });
  var days=(dailyPnlCache&&dailyPnlCache.days)||[];
  if(range==='m'){
    var withData=days.filter(function(d){ return d.bySym && Object.keys(d.bySym).length; });
    var ym=marketDate().slice(0,7);
    var inMonth=withData.filter(function(d){ return String(d.date).slice(0,7)===ym; });
    if(!inMonth.length && withData.length){
      ym=String(withData[withData.length-1].date).slice(0,7);
      inMonth=withData.filter(function(d){ return String(d.date).slice(0,7)===ym; });
    }
    label=ym.slice(0,4)+'年'+Number(ym.slice(5,7))+'月';
    inMonth.forEach(function(d){
      for(var s in d.bySym){ if(out[s]!==undefined) out[s]+=d.bySym[s]; }
    });
  } else {
    var r=lastAttribution;
    label=(r&&r.year?r.year+'年':'今年');
    if(r&&r.capGains){ ETF_SYMS.forEach(function(s){ out[s]=Number(r.capGains[s])||0; }); }
  }
  return { map:out, label:label };
}
function renderContrib(){
  var host=document.getElementById('contribRows'); if(!host) return;
  var pack=contribData(contribRange);
  var data=pack.map||{};
  var per=document.getElementById('contribPeriod'); if(per) per.textContent=pack.label||'';
  var list=ETF_SYMS.map(function(s){ return {sym:s, v:Number(data[s])||0}; }).sort(function(a,b){ return Math.abs(b.v)-Math.abs(a.v); });
  var mx=Math.max.apply(null, list.map(function(x){ return Math.abs(x.v); }))||0;
  if(!mx){ host.innerHTML='<div class="table-empty">还没有可归因的收益</div>'; return; }
  host.innerHTML=list.map(function(x){
    var w=Math.max(2, Math.abs(x.v)/mx*100);
    var pos=x.v>=0;
    return '<div class="contrib-row"><span class="csym">'+x.sym+'</span>'+
      '<span class="cbar"><i style="width:'+w.toFixed(1)+'%;background:'+(pos?'var(--ok)':'var(--red)')+'"></i></span>'+
      '<b class="cval '+(pos?'pos':'neg')+'">'+(pos?'+':'−')+fmtCompact(Math.abs(x.v))+'</b></div>';
  }).join('');
}
document.addEventListener('click', function(e){
  var b=e.target&&e.target.closest?e.target.closest('#contribSeg button'):null;
  if(!b) return;
  contribRange=b.getAttribute('data-range')||'m';
  var btns=document.querySelectorAll('#contribSeg button');
  for(var i=0;i<btns.length;i+=1){ btns[i].classList.toggle('is-on', btns[i]===b); }
  renderContrib();
});
window.__renderContrib=renderContrib;
function openTradeDetail(id){
  var t=null; for(var i=0;i<trades.length;i+=1){ if(String(trades[i].id)===String(id)){ t=trades[i]; break; } }
  if(!t) return;
  var buy=(Number(t.shares)||0)>0, held=0;
  for(var j=0;j<trades.length;j+=1){ if(trades[j].symbol===t.symbol) held+=Number(trades[j].shares)||0; }
  openDetail({ title:'交易详情', kicker:(buy?'买入':'卖出')+' · '+t.symbol,
    big:(buy?'+':'−')+fmtShares(Math.abs(Number(t.shares)||0))+' 股', tone:buy?'pos':'neg',
    meta:(t.date||'')+(t.time?' '+t.time:'')+' · 已同步云端',
    rows:[['成交金额',(buy?'−':'+')+fmtFull(Math.abs(Number(t.shares)||0)*Number(t.price||0))],
      ['成交价',fmtQuote(Number(t.price||0))],
      ['当前持仓',fmtShares(held)+' 股'],
      ['数据来源','手动记录']],
    actions:[{label:'编辑',kind:'ghost',onClick:function(){ closeDetail(); openTradeEdit(t.id); }},
      {label:'完成',kind:'primary',onClick:closeDetail}] });
}
function openCashDetail(id){
  var l=null; for(var i=0;i<cashLog.length;i+=1){ if(String(cashLog[i].id)===String(id)){ l=cashLog[i]; break; } }
  if(!l) return;
  var signed=cashSigned(l);
  openDetail({ title:'流水详情', kicker:l.type,
    big:(signed<0?'−':'+')+fmtFull(Math.abs(Number(l.amount)||0)), tone:signed<0?'neg':'pos',
    meta:(l.date||'')+(l.time?' '+l.time:'')+' · 已同步云端',
    rows:[['类型',l.type],['当前可用现金',fmtFull(getNetCash())],['数据来源','手动记录']],
    actions:[{label:'编辑',kind:'ghost',onClick:function(){ closeDetail(); openCashEdit(l.id); }},
      {label:'完成',kind:'primary',onClick:closeDetail}] });
}
function openHoldDetail(sym){
  var r=null; for(var i=0;i<holdRowsCache.length;i+=1){ if(holdRowsCache[i].sym===sym){ r=holdRowsCache[i]; break; } }
  if(!r) return;
  openDetail({ title:'持仓详情', kicker:r.sym,
    big:r.priced?fmtFull(r.value):'—',
    meta:fmtShares(Math.abs(r.shares))+' 股 · 均价 '+fmtQuote(Number(r.avgCost||0)),
    rows:[['持仓市值',r.priced?fmtFull(r.value):'—'],
      ['浮动盈亏',r.priced&&r.unrealPnL!=null?fmtPnLFull(r.unrealPnL):'—',r.priced&&r.unrealPnL!=null?(r.unrealPnL>=0?'pos':'neg'):''],
      ['收益率',r.priced&&r.pnlPct!=null?((r.pnlPct>=0?'+':'')+(r.pnlPct*100).toFixed(1)+'%'):'—',r.priced&&r.pnlPct!=null?(r.pnlPct>=0?'pos':'neg'):''],
      ['均价',fmtQuote(Number(r.avgCost||0))],
      ['数据来源','交易记录推算']],
    actions:[{label:'完成',kind:'ghost',onClick:closeDetail},{label:'清仓 '+r.sym,kind:'primary',onClick:function(){
      closeDetail();
      var tmp=document.createElement('button'); tmp.type='button'; tmp.className='trade-del'; tmp.setAttribute('data-hold', r.sym); tmp.style.display='none';
      document.body.appendChild(tmp); tmp.click(); tmp.remove();
    }}] });
}
function openDayDetail(ds){
  var rec=null, days=(dailyPnlCache&&dailyPnlCache.days)||[];
  for(var i=0;i<days.length;i+=1){ if(days[i].date===ds){ rec=days[i]; break; } }
  var rows=[];
  if(rec&&rec.bySym){
    var parts=[];
    var _thr=Math.max(1, Math.abs(Number(rec.pnl)||0)*0.01);
    for(var sym in rec.bySym){ if(Math.abs(rec.bySym[sym])>=_thr) parts.push([sym, rec.bySym[sym]]); }
    parts.sort(function(a,b){ return Math.abs(b[1])-Math.abs(a[1]); });
    parts.forEach(function(p){
      var tok=ETF_COLOR_TOKENS[p[0]];
      rows.push([p[0], fmtSignedMoney(p[1]), p[1]>=0?'pos':'neg', tok?('var('+tok+')'):'']);
    });
    if(!parts.length) rows.push(['当日无持仓变化','—']);
  }
  var dayTrades=trades.filter(function(t){ return String(t.date)===ds; });
  var monthSum=0; days.forEach(function(d){ if(String(d.date).slice(0,7)===String(ds).slice(0,7)&&d.pnl!=null) monthSum+=d.pnl; });
  if(dayTrades.length){
    rows.push(['当日成交', dayTrades.length+' 笔']);
    dayTrades.forEach(function(t){ rows.push([t.symbol+' '+(Number(t.shares)>0?'买入':'卖出'), fmtShares(Math.abs(t.shares))+' 股 @ '+fmtQuote(Number(t.price))]); });
  }
  if(!rows.length) rows.push([rec?'当日无持仓变化':'非交易日或无行情','—']);
  var wdList=['周日','周一','周二','周三','周四','周五','周六'];
  var wdDate=ds?new Date(ds+'T12:00:00Z'):null;
  var wd=(wdDate&&!isNaN(wdDate.getTime()))?wdList[wdDate.getUTCDay()]:'';
  openDetail({ title:'当日收益来源', kicker:wd?(ds+' · '+wd):ds,
    big:(rec&&rec.pnl!=null)?fmtSignedMoney(rec.pnl):'无行情', tone:(rec&&rec.pnl!=null)?(rec.pnl>=0?'pos':'neg'):'',
    meta:(rec&&rec.pct!=null)?((rec.pct>=0?'+':'')+rec.pct.toFixed(2)+'% · 本月累计 '+fmtSignedMoney(monthSum)):('本月累计 '+fmtSignedMoney(monthSum)),
    rows:rows });
}
function openDcaDetail(){
  var ym=marketDate().slice(0,7);
  var list=trades.filter(function(t){ return String(t.date).slice(0,7)===ym && CORE_SYMBOLS.indexOf(t.symbol)>=0; });
  var invested=list.reduce(function(s,t){ return s+Math.abs(Number(t.shares)||0)*Number(t.price||0); },0);
  var plan=Number(state.monthlyDCA)||2000;
  openDetail({ title:'本月定投', kicker:ym, big:fmtFull(invested),
    meta:'计划 '+fmtFull(plan)+' · 完成 '+Math.round(invested/Math.max(1,plan)*100)+'%',
    rows:[['成交笔数',list.length+' 笔'],['还差',fmtFull(Math.max(0,plan-invested))]].concat(list.map(function(t){
      return [t.date.slice(5)+' '+t.symbol, fmtShares(Math.abs(t.shares))+' 股 @ '+fmtQuote(Number(t.price))];
    })) });
}
function openAttrDetail(row){
  if(!lastAttribution) return;
  var r=lastAttribution;
  var label=(row.querySelector('.attribution-row-head span')||{}).textContent||'';
  var pctOf=function(v){ return (r.totalGain&&isFinite(r.totalGain))?((v/r.totalGain*100).toFixed(0)+'%'):'—'; };
  var rows=[];
  ETF_SYMS.forEach(function(sym){ var v=Number((r.capGains&&r.capGains[sym])||0); rows.push([sym+' 增值', fmtFull(v), v>=0?'pos':'neg']); });
  rows.push(['股息', fmtFull(r.dividend||0), (r.dividend||0)>=0?'pos':'neg']);
  rows.push(['其他', fmtFull(r.other||0), (r.other||0)>=0?'pos':'neg']);
  rows.push(['年初资产', fmtFull(r.startAssets||0)],['年末资产', fmtFull(r.endAssets||0)],['净入金', fmtFull(r.netDep||0)]);
  var symMatch=label.match(/^([A-Z]+)/);
  var big=fmtFull(r.totalGain), kicker=label||'总收益', meta='总收益 '+fmtFull(r.totalGain)+' · 可分项见下';
  var sv=null;
  if(symMatch && r.capGains && r.capGains[symMatch[1]]!=null) sv=Number(r.capGains[symMatch[1]])||0;
  if(sv!=null){ big=fmtFull(sv); kicker=symMatch[1]; meta='占总收益 '+pctOf(sv)+' · 该标的当年增值'; }
  else if(label.indexOf('股息')>=0){ big=fmtFull(r.dividend||0); kicker='股息'; meta='占总收益 '+pctOf(r.dividend||0); }
  else if(label.indexOf('其他')>=0){ big=fmtFull(r.other||0); kicker='其他'; meta='占总收益 '+pctOf(r.other||0); }
  openDetail({ title:'年度归因', kicker:kicker, big:big, tone:(String(big).indexOf('-')===0?'neg':'pos'), meta:meta, rows:rows });
}
function openHealthDetail(){
  var rows=[];
  document.querySelectorAll('.sb-health-row').forEach(function(r){
    var k=(r.querySelector('span')||{}).textContent||'';
    var v=(r.querySelector('b,strong,em')||{}).textContent||'';
    if(k) rows.push([k,v]);
  });
  openDetail({ title:'数据健康', kicker:'同步与备份', big:rows.length+' 项', rows:rows });
}
var pendingTrade=null;
function openTradeConfirm(t, shares, price, type, sym){
  var buy=type!=='sell', held=0;
  for(var i=0;i<trades.length;i+=1){ if(trades[i].symbol===sym) held+=trades[i].shares; }
  var cashAfter=getNetCash()+(buy?-1:1)*(Math.abs(shares)*Number(price));
  openDetail({ title:'确认这笔交易', kicker:(buy?'买入':'卖出')+' · '+sym,
    big:(buy?'+':'−')+fmtShares(Math.abs(shares))+' 股', tone:buy?'pos':'neg',
    meta:(t.date||'')+' · $'+Number(price).toFixed(2)+' / 股',
    rows:[['成交金额',(buy?'−':'+')+fmtFull(Math.abs(shares)*Number(price))],
      ['交易后现金',fmtFull(cashAfter)],
      ['交易后持仓',fmtShares(held+(buy?Math.abs(shares):-Math.abs(shares)))+' 股']],
    actions:[{label:'取消',kind:'ghost',onClick:function(){ pendingTrade=null; closeDetail(); }},
      {label:'确认记录',kind:'primary',onClick:commitPendingTrade}] });
  try{ haptic('light'); }catch(e){ logSwallowed('openTradeConfirm',e); }
}
function commitPendingTrade(){
  if(!pendingTrade) return;
  var t=pendingTrade; pendingTrade=null;
  var buy=Number(t.shares)>0;
  trades.push(t); trades.sort(function(a,b){return a.date.localeCompare(b.date)});
  saveTrades(); updatePortfolio(); updateDCA();
  var sh=document.getElementById('tfShares'), pr=document.getElementById('tfPrice');
  if(sh) sh.value=''; if(pr) pr.value='';
  try{ updateTradeEstimate(); }catch(e){ logSwallowed('commitPendingTrade',e); }
  addActivity((buy?'买入 ':'卖出 ')+t.symbol+' '+Math.abs(t.shares).toFixed(2)+'股 @ $'+t.price.toFixed(2));
  haptic('success');
  showToast('已记录 · '+(buy?'买入':'卖出')+' '+t.symbol+' '+fmtShares(Math.abs(t.shares))+' 股','ok');
  try{ closeDetail(); }catch(e){ logSwallowed('commitPendingTrade:closeDetail',e); }
  try{ closeTradeSheet(); }catch(e){ logSwallowed('closeTradeSheet',e); }
}
/* 行点击 → 统一详情 */
document.addEventListener('click', function(e){
  if(!e.target||!e.target.closest) return;
  if(e.target.closest('.trade-del')) return;
  var tr=e.target.closest('#tradeBody tr[data-trade-id]'); if(tr){ openTradeDetail(tr.getAttribute('data-trade-id')); return; }
  var cr=e.target.closest('#cashLogBody tr[data-cash-id]'); if(cr){ openCashDetail(cr.getAttribute('data-cash-id')); return; }
  var hr=e.target.closest('#holdBody tr[data-hold-sym], #holdList .hold-li[data-hold-sym]'); if(hr){ openHoldDetail(hr.getAttribute('data-hold-sym')); return; }
  var cell=e.target.closest('.daily-pnl-cell[data-date]'); if(cell){ openDayDetail(cell.getAttribute('data-date')); return; }
  var attr=e.target.closest('.attribution-row'); if(attr){ openAttrDetail(attr); return; }
  if(e.target.closest('.sb-health-row')){ openHealthDetail(); return; }
  if(e.target.closest('#dashWidgets .mobile-dca-track, #dashWidgets .mobile-dca-value, #dashWidgets .dca-heading h3') && !e.target.closest('input,button')){ openDcaDetail(); }
});
function initAllSheetDrag(){
  [['qaSheet',qaClose],['tradeSheet',closeTradeSheet],['cashSheet',closeCashSheet],['cashEditSheet',closeCashEditSheet],['dcaSheet',closeDcaSheet],['detailSheet',closeDetail]].forEach(function(pair){
    var sheet=document.getElementById(pair[0]); if(!sheet) return;
    var panel=sheet.querySelector('.qa-panel'); if(!panel) return;
    try{ enableSheetDrag(panel, pair[1]); }catch(e){ logSwallowed('enableSheetDrag', e); }
    var guardUntil=0;
    panel.addEventListener('pointerup', function(){ guardUntil=Date.now()+350; });
    sheet.onclick=function(e){ if(e.target!==sheet) return; if(Date.now()<guardUntil) return; try{ pair[1](); }catch(err){ logSwallowed('sheetClose',err); } };
  });
}
initAllSheetDrag();
var editingTradeId=null;
var editingCashId=null;
function syncTradeSheetMode(){
  var isEdit=editingTradeId!=null;
  var title=document.querySelector('#tradeSheet .qa-title span')||document.querySelector('#tradeSheet .qa-title');if(title)title.textContent=isEdit?'编辑交易':'记录买卖';
  var btn=document.getElementById('btnAddTrade');if(btn)btn.textContent=isEdit?'保存修改':'添加交易';
}
function openTradeSheet(){editingTradeId=null;syncTradeSheetMode();sheetOpen("tradeSheet");try{haptic("light")}catch(e){logSwallowed("openTradeSheet",e)}}
function openTradeEdit(id){
  var t=null;for(var i=0;i<trades.length;i+=1){if(String(trades[i].id)===String(id)){t=trades[i];break}}
  if(!t)return;
  editingTradeId=t.id;syncTradeSheetMode();
  var typeEl=document.getElementById('tfType'),assetEl=document.getElementById('tfAsset'),dateEl=document.getElementById('tfDate'),priceEl=document.getElementById('tfPrice'),sharesEl=document.getElementById('tfShares');
  if(typeEl)typeEl.value=Number(t.shares)<0?'sell':'buy';
  if(assetEl)assetEl.value=t.symbol;
  if(dateEl)dateEl.value=t.date||marketDate();
  if(priceEl)priceEl.value=String(Number(t.price)||'');
  if(sharesEl)sharesEl.value=String(Math.abs(Number(t.shares)||0));
  syncTradeControls();
  sheetOpen("tradeSheet");
  try{haptic("light")}catch(e){logSwallowed("openTradeEdit",e)}
}
function closeTradeSheet(){editingTradeId=null;syncTradeSheetMode();sheetClose("tradeSheet")}
function openCashSheet(){var d=document.getElementById('hmCashDate');if(d&&!d.value)d.value=localDate();sheetOpen("cashSheet");try{haptic("light")}catch(e){logSwallowed("openCashSheet",e)}}
function closeCashSheet(){sheetClose("cashSheet")}
function openCashEdit(id){
  var l=null;for(var i=0;i<cashLog.length;i+=1){if(String(cashLog[i].id)===String(id)){l=cashLog[i];break}}
  if(!l)return;
  editingCashId=l.id;
  var dEl=document.getElementById('ceDate'),tEl=document.getElementById('ceType'),aEl=document.getElementById('ceAmount');
  if(dEl)dEl.value=l.date||localDate();
  if(tEl){
    var hasOpt=false;
    for(var j=0;j<tEl.options.length;j+=1){if(tEl.options[j].value===l.type){hasOpt=true;break}}
    if(!hasOpt&&l.type){var opt=document.createElement('option');opt.value=l.type;opt.textContent=l.type;tEl.appendChild(opt)}
    tEl.value=l.type||'入金';
  }
  if(aEl)aEl.value=String(Math.abs(Number(l.amount)||0));
  sheetOpen('cashEditSheet');
  try{haptic('light')}catch(e){logSwallowed('openCashEdit',e)}
}
function closeCashEditSheet(){editingCashId=null;sheetClose('cashEditSheet')}
(function bindCashEditSheet(){
  var cancel=document.getElementById('btnCancelCashEdit'),save=document.getElementById('btnSaveCashEdit');
  if(cancel)cancel.addEventListener('click',closeCashEditSheet);
  if(save)save.addEventListener('click',function(){
    if(editingCashId==null)return;
    var dt=(document.getElementById('ceDate')||{}).value||'';
    var ty=(document.getElementById('ceType')||{}).value||'';
    var am=parseFloat((document.getElementById('ceAmount')||{}).value);
    var res=applyCashLogEdit(cashLog,editingCashId,{date:dt,type:ty,amount:am},cashBalance,getNetCash());
    if(!res.ok){showToast(res.error||'修改失败','err');return}
    cashBalance=res.cashBalance;cashLog=res.cashLog;
    saveCash();saveCashLog();
    addActivity('修改资金流水 '+ty+' '+fmtFull(Math.abs(res.next.amount))+' · '+dt);
    refreshCashUI();updatePortfolio();
    haptic('success');showToast('已更新资金流水','ok');
    closeCashEditSheet();
  });
})();
var _lastDashRows=null,_lastDashTotalVal=0,_lastDashSignal=null;
function renderDashboardSignal(rowsArg,totalValArg){
  if(Array.isArray(rowsArg)){_lastDashRows=rowsArg;_lastDashTotalVal=Number(totalValArg)||0}
  var bar=document.getElementById('dashSignalBar');if(!bar)return;
  var now=new Date(),m=now.getMonth()+1,d=now.getDate();
  var next=new Date(now.getFullYear()+((m===12&&d>31)?1:0),11,31,23,59,59);
  if(next<=now)next=new Date(now.getFullYear()+1,11,31,23,59,59);
  var days=Math.max(0,Math.ceil((next-now)/86400000));
  var maxDrift=0;
  if(_lastDashRows&&_lastDashTotalVal>0){
    var tgts=legTargets();
    _lastDashRows.forEach(function(r){
      if(!r||!r.priced)return;
      var curPct=(r.value/_lastDashTotalVal)*100;
      var tgtPct=(Number(tgts[r.sym])||0)*100;
      maxDrift=Math.max(maxDrift,Math.abs(curPct-tgtPct));
    });
  }
  var sig=pickDashboardSignal({daysToRebalance:days,maxDriftPct:maxDrift,regimeBySym:regimeBySym,symbols:ETF_SYMS});
  _lastDashSignal=sig;
  if(!sig){bar.hidden=true;return}
  bar.hidden=false;
  bar.dataset.tone=sig.tone||'info';
  var tEl=document.getElementById('dashSignalText'),aEl=document.getElementById('dashSignalAction');
  if(tEl)tEl.textContent=sig.text;
  if(aEl)aEl.textContent=sig.action+' ›';
}
(function bindDashboardSignal(){
  var bar=document.getElementById('dashSignalBar');if(!bar)return;
  bar.addEventListener('click',function(){
    var sig=_lastDashSignal;if(!sig)return;
    if(sig.kind==='rebalance'){
      switchTab('console');
      setTimeout(function(){var el=document.getElementById('yearRebalanceCard');if(el&&el.scrollIntoView)el.scrollIntoView({behavior:'smooth',block:'start'})},120);
    }else if(sig.kind==='trend'){
      if(sig.symbol)marketSymbol=sig.symbol;
      switchTab('analysis');
      setAnalysisView('watch');
      setTimeout(function(){var el=document.querySelector('.market-trend-card');if(el&&el.scrollIntoView)el.scrollIntoView({behavior:'smooth',block:'start'})},160);
    }
  });
  setTimeout(function(){try{if(!regimeBySym[ETF_SYMS[0]])refreshMarketTrend(false)}catch(e){logSwallowed('dashTrendWarm',e)}},1800);
})();
function dcaBatchRowsFromInputs(){return CORE_SYMBOLS.map(function(sym){var row=document.querySelector('[data-dca-symbol="'+sym+'"]');return{symbol:sym,shares:row?row.querySelector('[data-dca-shares]').value:'',price:row?row.querySelector('[data-dca-price]').value:''}})}
function setDcaBatchError(message){var el=document.getElementById('dcaBatchError');if(!el)return;el.textContent=message||'';el.classList.toggle('show',!!message)}
function updateDcaBatchPreview(){var dateEl=document.getElementById('dcaBatchDate'),batch=parseDcaBatch({date:dateEl?dateEl.value:'',rows:dcaBatchRowsFromInputs()}),plan=getEffectiveDCA(),total=batch.total||0,active=batch.rows.length;CORE_SYMBOLS.forEach(function(sym){var row=document.querySelector('[data-dca-symbol="'+sym+'"]');if(!row)return;var priceEl=row.querySelector('[data-dca-price]'),amountEl=row.querySelector('[data-dca-amount]'),reference=Number(livePrices[sym])||0;if(priceEl)priceEl.placeholder=reference>0?'$'+reference.toFixed(2):'成交价';var found=batch.rows.find(function(item){return item.symbol===sym});if(amountEl)amountEl.textContent=found?fmtFull(found.amount):'$0.00'});var planEl=document.getElementById('dcaBatchPlan'),totalEl=document.getElementById('dcaBatchTotal'),diffEl=document.getElementById('dcaBatchDiff'),save=document.getElementById('btnSaveDcaBatch');if(planEl)planEl.textContent=fmtFull(plan);if(totalEl)totalEl.textContent=fmtFull(total);if(diffEl){var diff=total-plan;diffEl.textContent=(diff>=0?'+':'-')+fmtFull(Math.abs(diff));diffEl.style.color=diff>=0?'var(--accent)':'var(--orange)'}if(save)save.textContent='保存本次成交'+(active?' · '+active+' 笔':'');setDcaBatchError(batch.empty?'':(batch.errors[0]?batch.errors[0].message:''));return batch}
function openDcaSheet(){var dateEl=document.getElementById('dcaBatchDate');if(dateEl&&!dateEl.value)dateEl.value=marketDate();sheetOpen('dcaSheet');updateDcaBatchPreview();try{haptic('light')}catch(e){logSwallowed('openDcaSheet',e)}}
function closeDcaSheet(){sheetClose('dcaSheet')}
function saveDcaBatch(){var batch=updateDcaBatchPreview();if(!batch.ok){var error=batch.errors[0];if(error){var el=error.symbol?document.getElementById((error.field==='price'?'dcaPrice':'dcaShares')+error.symbol):(error.field==='date'?document.getElementById('dcaBatchDate'):document.getElementById('dcaSharesQQQM'));if(el)el.focus()}setDcaBatchError(error?error.message:'请检查成交记录');return}var available=getNetCash();if(batch.total>available+0.000001){var msg='可用现金不足：本次成交 '+fmtFull(batch.total)+'，当前可用 '+fmtFull(available)+'。请先记录券商入金，已填写内容会保留。';setDcaBatchError(msg);showToast(msg,'err');return}var oldTrades=trades.slice(),time=marketClock(),added=[];batch.rows.forEach(function(row){var trade={id:tradeIdCounter++,symbol:row.symbol,date:batch.date,time:time,shares:row.shares,price:row.price,type:'buy'};added.push(trade);trades.push(trade)});trades.sort(function(a,b){return a.date.localeCompare(b.date)});saveTrades();updatePortfolio();updateDCA();updateSidebar();updateSidebarPrices();addActivity('定投成交 '+added.length+' 笔 · '+fmtFull(batch.total)+' · '+batch.date);closeDcaSheet();CORE_SYMBOLS.forEach(function(sym){var row=document.querySelector('[data-dca-symbol="'+sym+'"]');if(row){row.querySelector('[data-dca-shares]').value='';row.querySelector('[data-dca-price]').value=''}});haptic('success');showToast('已记录本月定投 '+added.length+' 笔 · '+fmtFull(batch.total),'ok',function(){trades=oldTrades.slice();saveTrades();updatePortfolio();updateDCA();updateSidebar();updateSidebarPrices();showToast('已撤销本次定投记录')})}
(function initDcaBatchSheet(){var btn=document.getElementById('btnDcaBatch');if(btn)btn.addEventListener('click',openDcaSheet);var save=document.getElementById('btnSaveDcaBatch');if(save)save.addEventListener('click',saveDcaBatch);var date=document.getElementById('dcaBatchDate');if(date)date.addEventListener('change',updateDcaBatchPreview);document.querySelectorAll('#dcaSheet [data-dca-shares],#dcaSheet [data-dca-price]').forEach(function(el){el.addEventListener('input',updateDcaBatchPreview)});var s=document.getElementById('dcaSheet');if(s){var p=s.querySelector('.qa-panel');if(p)enableSheetDrag(p,closeDcaSheet)}})();(function initConsoleSheets(){[["btnTradeSheet","tradeSheet",openTradeSheet,closeTradeSheet],["btnCashSheet","cashSheet",openCashSheet,closeCashSheet]].forEach(function(pair){var btn=document.getElementById(pair[0]);if(btn)btn.addEventListener("click",pair[2]);var s=document.getElementById(pair[1]);if(!s)return;var p=s.querySelector(".qa-panel");if(p)enableSheetDrag(p,pair[3]);});})();function initQaDrag(){var s=document.getElementById('qaSheet');if(!s)return;var p=s.querySelector('.qa-panel');if(p)enableSheetDrag(p,qaClose)}
/* v443 / v492：指针按下即给视觉反馈（原生 app 手感）；滑动 >6px 立即撤销，滚动列表行不拖影。 */
(function pressFeedback(){try{var SEL='button,a,[role="button"],.watch-row,.asset-row,.collapsible-header,.price-pill,.seg,.record-seg',ROW_SEL='.watch-row,.asset-row,.collapsible-header';document.addEventListener('pointerdown',function(e){var t=e.target,el=t&&t.closest?t.closest(SEL):null;if(!el||el.disabled)return;var sx=e.clientX,sy=e.clientY,delayTimer=0,isRow=el.matches&&el.matches(ROW_SEL);var apply=function(){el.classList.add('is-pressed')};if(isRow){delayTimer=setTimeout(apply,55)}else{apply()}var cleanup=function(){if(delayTimer){clearTimeout(delayTimer);delayTimer=0}el.classList.remove('is-pressed');document.removeEventListener('pointermove',onMove);document.removeEventListener('pointerup',cleanup);document.removeEventListener('pointercancel',cleanup)};var onMove=function(me){if(Math.abs(me.clientX-sx)>6||Math.abs(me.clientY-sy)>6)cleanup()};document.addEventListener('pointermove',onMove,{passive:true});document.addEventListener('pointerup',cleanup,{passive:true});document.addEventListener('pointercancel',cleanup,{passive:true})},{passive:true})}catch(e){logSwallowed('pressFeedback',e)}})();
function syncSheetLock(){document.body.classList.toggle('sheet-open',!!document.querySelector('.qa-sheet.open'))}
document.addEventListener('keydown',function(e){
  if(e.key!=='Escape')return;
  var open=document.querySelector('.qa-sheet.open');
  if(!open)return;
  e.preventDefault();
  var __all=document.querySelectorAll('.qa-sheet.open');
  if(__all.length>1){
    var __closers={qaSheet:qaClose,tradeSheet:closeTradeSheet,cashSheet:closeCashSheet,cashEditSheet:closeCashEditSheet,dcaSheet:closeDcaSheet,detailSheet:closeDetail,snapshotSheet:closeSnapshotSheet};
    for(var __i=__all.length-1;__i>=0;__i-=1){ var __id=__all[__i].id; var __fn=__closers[__id]; if(__fn){ __fn(); } else { __all[__i].classList.remove('open'); } }
    return;
  }
  var closers={qaSheet:qaClose,tradeSheet:closeTradeSheet,cashSheet:closeCashSheet,cashEditSheet:closeCashEditSheet,dcaSheet:closeDcaSheet,detailSheet:closeDetail,snapshotSheet:closeSnapshotSheet};
  var fn=closers[open.id];
  if(fn){ fn(); } else { open.classList.remove('open'); }
});
document.querySelectorAll('.qa-sheet').forEach(function(s){new MutationObserver(syncSheetLock).observe(s,{attributes:true,attributeFilter:['class']})});
initQaDrag();
function qaDeposit(shouldFocus){qaClose();switchTab('console');setTimeout(function(){openCashSheet();if(shouldFocus){var e=document.getElementById('hmCashAmt');if(e)e.focus()}},260)}
/* v443：快捷操作里的"记定投"——直接打开本月定投成交录入（不生成订单）。 */
function qaDca(){qaClose();switchTab('console');setTimeout(function(){try{openDcaSheet()}catch(e){logSwallowed('qaDca',e)}},260)}
function qaBuy(){qaClose();switchTab('console');var t=document.getElementById('tfType');if(t)t.value='buy';syncTradeControls();setTimeout(function(){openTradeSheet()},260)}
function qaSell(){qaClose();switchTab('console');var t=document.getElementById('tfType');if(t)t.value='sell';syncTradeControls();setTimeout(function(){openTradeSheet()},260)}


function updateAlerts(){
  var nowInstant=new Date();
  renderAlerts(document,buildAlerts({now:nowInstant,trades:trades,state:state}));
}
 document.addEventListener('click',function(event){var target=event.target;if(!target||!target.closest)return;var dismiss=target.closest('[data-alert-dismiss]');if(dismiss){event.preventDefault();event.stopPropagation();var key=String(dismiss.getAttribute('data-alert-dismiss')||'');updateAlerts();return}var action=target.closest('[data-alert-action]');if(action){var next=action.getAttribute('data-alert-action');qaClose();if(next==='dca')openDcaSheet();else switchTab(next)}});

function updatePresentationMeta(){var dateEl=document.getElementById('desktopDate'),now=new Date(),cn=zonedDateParts(now,HOME_TIME_ZONE),ny=zonedDateParts(now,MARKET_TIME_ZONE),cnWeek={Sun:'星期日',Mon:'星期一',Tue:'星期二',Wed:'星期三',Thu:'星期四',Fri:'星期五',Sat:'星期六'};if(dateEl)dateEl.innerHTML=fmtSepHtml('北京时间 '+Number(cn.month)+'月'+Number(cn.day)+'日 · '+cnWeek[cn.weekday]+' · '+cn.hour+':'+cn.minute);var mins=(Number(ny.hour)||0)*60+(Number(ny.minute)||0),weekday=['Mon','Tue','Wed','Thu','Fri'].indexOf(ny.weekday)>=0,isSession=weekday&&mins>=570&&mins<960,stateEl=document.getElementById('desktopMarketState'),stateWrap=stateEl&&stateEl.closest('.market-open');if(stateEl)stateEl.innerHTML=fmtSepHtml('美东 '+ny.month+'/'+ny.day+' '+ny.hour+':'+ny.minute+' · '+(isSession?MARKET_SESSION_LABELS.open:MARKET_SESSION_LABELS.closed));if(stateWrap)stateWrap.classList.toggle('is-closed',!isSession)}
(function initPresentationMeta(){updatePresentationMeta();setInterval(updatePresentationMeta,60000);var labels={divSym:'股息标的',tradeFilterSym:'交易标的筛选',cashFilter:'资金流水筛选',attrYear:'年度归因年份'};Object.keys(labels).forEach(function(id){var el=document.getElementById(id);if(el&&!el.getAttribute('aria-label'))el.setAttribute('aria-label',labels[id])})})();

function updateSyncBanner(){applySyncBanner(document,syncBannerView(loadSyncState(),Date.now()))}
function initSyncBanner(){bindSyncBanner({doc:document,onRetry:function(){if(typeof autoPull==='function')try{autoPull()}catch(e){logSwallowed("initSyncBanner",e)}},onExport:function(){var b=document.getElementById('btnExportData');if(b)b.click()},onDismiss:function(){var s=loadSyncState();s.bannerDismissedAt=Date.now();saveSyncState(s)}})}
if(document.readyState==='loading'){document.addEventListener('DOMContentLoaded',initSyncBanner)}else{initSyncBanner()}


/* v248：设置面板搬移 / 整屏抽屉 / 手机端手风琴（含各自的启动时机与 resize 监听） */
bindSettingsPanel();


/* v248：触感委托（haptic 定义已搬到 settings-view.js） */
bindHaptics();
var sbBuildEl=document.getElementById('sbBuild');if(sbBuildEl)sbBuildEl.textContent=APP_BUILD;
var sbDeskBuildEl=document.getElementById('sbDesktopBuild');if(sbDeskBuildEl)sbDeskBuildEl.textContent=APP_BUILD;
var setBuildEl=document.getElementById('settingsBuildTag');if(setBuildEl)setBuildEl.textContent=APP_BUILD;
(function initDesktopSideNav(){
  var nav=document.getElementById('desktopSideNav');
  if(nav){
    nav.addEventListener('click',function(e){
      var btn=e.target&&e.target.closest?e.target.closest('[data-side-tab]'):null;
      if(!btn)return;
      var t=btn.getAttribute('data-side-tab');
      if(t)switchTab(t);
    });
  }
  if(window.innerWidth>=1024){
    document.querySelectorAll('#recordPanelData .collapsible-card.collapsed').forEach(function(c){c.classList.remove('collapsed')});
  }
})();
/* ===== 观察列表 + ETF 前十大构成股（数据来自 Worker，只读，不进同步） ===== */var WATCH_KEY=KEYS.watchlist;var watchList=normalizeWatchlist((function(){try{return JSON.parse(readRaw(WATCH_KEY)||'[]')}catch(e){return[]}})());var watchQuotes={},holdingsData={},watchCaps={},watchFetchedAt=0,watchRefreshing=false,watchInvalid=[],watchMissing=[],watchSort='default';
/* v399：市值缓存 6 小时；缺失 15 分钟重试。键升 v3（v399 用 v2；v400 再升一级让旧缺失退避立即作废） */
var CAPS_KEY='wealth_marketcap_v4',CAPS_TTL=6*60*60*1000,CAP_MISS_TTL=15*60*1000,capsFetchedAt=0,capBasePrice={},watchCapMissAt={},watchCapMissCount={};
(function(){try{var v=readJSON(CAPS_KEY,null);if(v&&v.caps&&v.at){for(var k in v.caps){var cv=Number(v.caps[k]);if(cv>0)watchCaps[k]=cv}if(v.miss){for(var m in v.miss){var e=v.miss[m]||{};watchCapMissAt[m]=Number(e.at)||0;watchCapMissCount[m]=Number(e.count)||1}}capsFetchedAt=Number(v.at)||0;if(v.prices){for(var pk in v.prices){var pv=Number(v.prices[pk]);if(pv>0)capBasePrice[pk]=pv}}}}catch(e){logSwallowed("loadCapsCache",e)}})();function saveWatch(next){watchList=normalizeWatchlist(next);try{LS.setItem(WATCH_KEY,JSON.stringify(watchList))}catch(e){logSwallowed("saveWatch",e)}renderWatch();renderWatchManage();try{markDirty('watchlist');autoPushDebounce()}catch(e){logSwallowed("saveWatch",e)}}
/* v249：观察列表的状态与写操作注入给视图层（getter 保证读的是最新值） */
configureWatchUI({get watchList(){return watchList},get watchQuotes(){return watchQuotes},get holdingsData(){return holdingsData},get watchCaps(){return watchCaps},get capsFetchedAt(){return capsFetchedAt},get capBasePrice(){return capBasePrice},ensureCap:ensureCap,get watchFetchedAt(){return watchFetchedAt},get watchInvalid(){return watchInvalid},get watchMissing(){return watchMissing},get trades(){return trades},get livePrices(){return livePrices},get liveQuoteData(){return liveQuoteData},get ETF_SYMS(){return ETF_SYMS},saveWatch:saveWatch,refreshMarket:refreshMarket,showToast:showToast});
/* v311：行情抓取并发去重 —— 启动时观察列表初始化与首页行情会各调一次，以前会整份重复请求（holdings ×2 + quotes ×2） */var marketInFlight=null;function fetchMarketData(){if(marketInFlight)return marketInFlight;var p=fetchMarketDataImpl();marketInFlight=p.then(function(r){marketInFlight=null;return r},function(e){marketInFlight=null;throw e});return marketInFlight}
function fetchMarketDataImpl(){
  var base=(syncCfg&&syncCfg.url?syncCfg.url:location.origin).replace(/\/$/,'');
  var holdFresh=Date.now()-(holdingsFetchedAt||0)<30*60*1000;
  var needHold=!holdFresh||CORE_SYMBOLS.some(function(sym){return !(holdingsData[sym]&&holdingsData[sym].list)});
  var holdReqs=needHold?CORE_SYMBOLS.map(function(sym){return fetchWithTimeout(base+'/api/holdings?symbol='+sym).then(function(r){return r.ok?r.json():null}).catch(function(){return null})}):[];
  return Promise.all(holdReqs).then(function(list){
    var holdHit=false;
    list.forEach(function(item){if(item&&item.ok&&item.list){holdingsData[item.symbol]=item;holdHit=true}});
    if(holdHit)holdingsFetchedAt=Date.now();
    var symbols=collectQuoteSymbols(watchList,holdingsData);
    try{trades.forEach(function(t){var hs=String(t&&t.symbol||'').toUpperCase();if(hs&&!CRYPTO_CODES[hs]&&symbols.indexOf(hs)<0)symbols.push(hs)})}catch(e){logSwallowed("fetchMarketData:held",e)}
    CORE_SYMBOLS.concat(['SGOV']).forEach(function(s){if(!CRYPTO_CODES[s]&&symbols.indexOf(s)<0)symbols.push(s)});
    if(!symbols.length){watchFetchedAt=Date.now();renderWatch();renderHoldings();return}
    var QUOTE_CHUNK=25,qChunks=[];
    for(var qi=0;qi<symbols.length;qi+=QUOTE_CHUNK)qChunks.push(symbols.slice(qi,qi+QUOTE_CHUNK));
    return Promise.all(qChunks.map(function(chunk){
      return fetchWithTimeout(base+'/api/quotes?symbols='+encodeURIComponent(chunk.join(','))).then(function(r){return r.ok?r.json():null}).catch(function(){return null});
    })).then(function(packs){
      var mergedQuotes={},mergedInvalid=[],mergedMissing=[],gotAny=false;
      packs.forEach(function(data){
        if(!data||!data.ok||!data.quotes)return;
        gotAny=true;
        for(var k in data.quotes)mergedQuotes[k]=data.quotes[k];
        (data.invalid||[]).forEach(function(s){if(mergedInvalid.indexOf(s)<0)mergedInvalid.push(s)});
        (data.missing||[]).forEach(function(s){if(mergedMissing.indexOf(s)<0)mergedMissing.push(s)});
      });
      if(gotAny){
        cacheQuoteBatch(mergedQuotes);
        for(var mk in mergedQuotes){watchQuotes[mk]=mergedQuotes[mk];mirrorQuoteIntoLive(mk,mergedQuotes[mk])}
        watchInvalid=mergedInvalid;
        watchMissing=mergedMissing;
        watchFetchedAt=Date.now();
      }
      scheduleCaps();
    }).catch(function(){});
  }).then(function(){
    renderWatch();renderHoldings();
    try{refreshPrices();updateSidebarPrices();updateMobStatusBar();updatePortfolio()}catch(e){logSwallowed("fetchMarketData",e)}
  });
}
function refreshMarket(force){if(watchRefreshing)return;if(force&&Date.now()-watchFetchedAt<3000)return;if(!force&&Date.now()-watchFetchedAt<60000)return;watchRefreshing=true;fetchMarketData().then(function(){watchRefreshing=false},function(){watchRefreshing=false})}
/* ===== 市值：不占首屏 =====
   ① 首屏渲染完之后再拉（省得和价格/行情抢那 6 条并发连接）；
   ② 一次最多 12 只（服务端上限），分块串行，服务端返回 deferred 就继续下一轮；
   ③ 点开某一行时如果这只还没市值，ensureCap 会立刻单独拉这一只。 */
var CAP_CHUNK=12,capPending={},capTimer=0;
function capBase(){return (syncCfg&&syncCfg.url?syncCfg.url:location.origin).replace(/\/$/,'')}
function capSymsList(){var out=[],seen={};function add(s){s=String(s||'').toUpperCase();if(!s||seen[s])return;seen[s]=1;out.push(s)}normalizeWatchlist(watchList).forEach(function(i){if(i.enabled)add(i.sym)});/* v442：三只核心 ETF 的成分都要预取，QQQM 独有成分不再显示省略号 */ETF_SYMS.forEach(function(k){var d=holdingsData[k];if(d&&d.list)d.list.forEach(function(it){add(it.sym)})});return out}
/* v399：缺失重试的退避 —— 15m → 30m → 1h → … → 6h。
   GOLD/SKHYV 这类永远没有市值的标的不会让"缺失"每 15 分钟空转一次。 */
function capRetryDue(sym){
  if(Number(watchCaps[sym])>0)return false;
  var at=Number(watchCapMissAt[sym])||0;
  if(!at)return true;
  var n=Math.max(1,Number(watchCapMissCount[sym])||1);
  var wait=Math.min(CAP_MISS_TTL*Math.pow(2,n-1),CAPS_TTL);
  return Date.now()-at>=wait;
}
/* v399：刷新失败绝不把已经拿到的值改成 null —— 只有从来没成功过才显示「—」 */
function applyCapPayload(mc,requested){if(!mc||!mc.ok)return;var ck;for(ck in (mc.caps||{})){var cv=Number(mc.caps[ck]);if(cv>0){watchCaps[ck]=cv;var px=Number(livePrices[ck]||(liveQuoteData[ck]&&liveQuoteData[ck].price)||(watchQuotes[ck]&&watchQuotes[ck].price));if(px>0)capBasePrice[ck]=px;delete watchCapMissAt[ck];delete watchCapMissCount[ck]}}(mc.missing||[]).forEach(function(s){if(!(Number(watchCaps[s])>0)){watchCaps[s]=null;watchCapMissAt[s]=Date.now();watchCapMissCount[s]=(watchCapMissCount[s]||0)+1}});(requested||[]).forEach(function(s){if(!Object.prototype.hasOwnProperty.call(watchCaps,s)){watchCaps[s]=null;watchCapMissAt[s]=Date.now();watchCapMissCount[s]=(watchCapMissCount[s]||0)+1}});(mc.deferred||[]).forEach(function(s){if(!(Number(watchCaps[s])>0))delete watchCaps[s]})}
function resolveCapWaiters(sym){var list=capPending[sym];if(!list)return;delete capPending[sym];list.forEach(function(fn){try{fn(watchCaps[sym])}catch(e){logSwallowed("resolveCapWaiters",e)}})}
function ensureCap(sym,cb){var s=String(sym||'').toUpperCase();if(!s)return;if(Number(watchCaps[s])>0){if(cb)try{cb(watchCaps[s])}catch(e){logSwallowed("ensureCap",e)}return}if(Object.prototype.hasOwnProperty.call(watchCaps,s)&&watchCaps[s]===null&&!capRetryDue(s)){if(cb)try{cb(null)}catch(e){logSwallowed("ensureCap",e)}return}var list=capPending[s];if(list){if(cb)list.push(cb);return}capPending[s]=cb?[cb]:[];fetchWithTimeout(capBase()+'/api/marketcap?symbols='+encodeURIComponent(s)).then(function(r){return r.ok?r.json():null}).then(function(mc){applyCapPayload(mc,[s]);resolveCapWaiters(s);saveCapsCache()}).catch(function(){resolveCapWaiters(s)})}
function fetchMarketCaps(){var round=0;var pass=function(){if(round>=3)return Promise.resolve();round+=1;var unknown=capSymsList().filter(function(s){if(Number(watchCaps[s])>0)return false;if(!Object.prototype.hasOwnProperty.call(watchCaps,s))return true;return capRetryDue(s)});if(!unknown.length)return Promise.resolve();var chunks=[],i;for(i=0;i<unknown.length;i+=CAP_CHUNK)chunks.push(unknown.slice(i,i+CAP_CHUNK));var run=function(k){if(k>=chunks.length)return Promise.resolve();var chunk=chunks[k];return fetchWithTimeout(capBase()+'/api/marketcap?symbols='+encodeURIComponent(chunk.join(','))).then(function(r){return r.ok?r.json():null}).then(function(mc){applyCapPayload(mc,chunk);chunk.forEach(resolveCapWaiters)}).catch(function(){}).then(function(){return run(k+1)})};return run(0).then(pass)};return pass().then(saveCapsCache)}
function scheduleCaps(){try{clearTimeout(capTimer)}catch(e){logSwallowed("scheduleCaps",e)}var due=capSymsList().some(capRetryDue);if(!due&&Date.now()-capsFetchedAt<CAPS_TTL)return;capTimer=setTimeout(function(){fetchMarketCaps()},1500)}
function saveCapsCache(){try{var good={},miss={};for(var k in watchCaps){var n=Number(watchCaps[k]);if(n>0)good[k]=n}for(var m in watchCapMissAt){if(!(Number(watchCaps[m])>0))miss[m]={at:watchCapMissAt[m],count:watchCapMissCount[m]||1}}writeJSON(CAPS_KEY,{at:Date.now(),caps:good,miss:miss,prices:capBasePrice});capsFetchedAt=Date.now()}catch(e){logSwallowed("saveCapsCache",e)}}
initWatchUI();
(function initDateFillState(){var mark=function(el){if(el&&el.tagName==='INPUT'&&el.type==='date')el.classList.toggle('has-val',!!el.value)};var markAll=function(){document.querySelectorAll('input[type=date]').forEach(mark)};['input','change'].forEach(function(ev){document.addEventListener(ev,function(e){mark(e.target)},true)});markAll();setTimeout(markAll,900)})();

function forceUploadLocal(){showApproval({title:'强制上传本地数据',message:'将用本机数据覆盖云端（包含你刚刚的删除操作）。如果其他设备有更新的改动，会被这次上传覆盖。',confirmText:'强制上传',onConfirm:function(){var base=(syncCfg&&syncCfg.url?syncCfg.url:location.origin).replace(/\/$/,'');if(!syncCfg||!syncCfg.url){showToast('未配置云同步','err');return}var payload={};try{SYNC_KEYS.forEach(function(k){payload[k]=localValOf(k)})}catch(e){showToast('读取本地数据失败','err');return}showBusyToast('正在上传本机数据');syncFetchWithoutHealth('POST',payload).then(function(){SYNC_KEYS.forEach(function(k){try{clearDirty(k)}catch(e){logSwallowed("forceUploadLocal",e)}});try{var s=loadSyncState();s.pendingConflicts=[];s.lastSyncErrorAt=0;s.lastSyncError='';s.failStreak=0;saveSyncState(s)}catch(e){logSwallowed("forceUploadLocal",e)}try{recordSyncSuccess('push',Date.now())}catch(e){logSwallowed("forceUploadLocal:record",e)}showToast('已用本机数据覆盖云端','ok');renderSyncHealth()}).catch(function(e){showToast('上传失败：'+(e&&e.message?e.message:'未知错误'),'err')})}})}function initForceUpload(){var b=document.getElementById('syncForceUpload');if(b)b.addEventListener('click',forceUploadLocal)}
if(document.readyState==='loading'){document.addEventListener('DOMContentLoaded',initForceUpload)}else{initForceUpload()}

/* 打包成 IIFE 后，把内联事件用到的入口显式暴露到 window */
if(typeof window!=='undefined'){
  var __globals={clearAllData:clearAllData,logoutNow:logoutNow,openAdvancedSettings:openAdvancedSettings,openMobileSettings:openMobileSettings,qaBuy:qaBuy,qaDca:qaDca,openTradeSheet:openTradeSheet,closeTradeSheet:closeTradeSheet,openCashSheet:openCashSheet,closeCashSheet:closeCashSheet,closeCashEditSheet:closeCashEditSheet,openDcaSheet:openDcaSheet,closeDcaSheet:closeDcaSheet,qaClose:qaClose,qaDeposit:qaDeposit,qaSell:qaSell,qaToggle:qaToggle,switchTab:switchTab,setAnalysisView:setAnalysisView,toggleDisplayCurrency:toggleDisplayCurrency,openTradeDetail:openTradeDetail,openCashDetail:openCashDetail,openHoldDetail:openHoldDetail,openDetail:openDetail,closeDetail:closeDetail,togglePrivacy:togglePrivacy,toggleTheme:toggleTheme,copyDiagnostics:copyDiagnostics,showBusyToast:showBusyToast,showToast:showToast,localValOf:localValOf,buildPushData:buildPushData,loadSyncState:loadSyncState,createBackupData:createBackupData,refreshMarket:refreshMarket,saveWatch:saveWatch};
  for(var __k in __globals){try{if(typeof __globals[__k]==='function')window[__k]=__globals[__k]}catch(e){logSwallowed("initForceUpload",e)}}
}


/* ===== v301：可点行可达性（渲染后属性注入 + 事件委托，同样不改任何模板字符串） =====
   现状：持仓/观察/敞口这些行只认鼠标点击（事件委托），没有 role、不可聚焦，键盘和读屏用户够不到。
   这里统一补 role="button" + tabindex="0"，把 Enter/Space 映射成点击。 */
(function(){
  var SEL='.watch-row,.hold-row,.asset-row';
  function markRows(){
    try{
      var list=document.querySelectorAll(SEL);
      for(var i=0;i<list.length;i+=1){
        var el=list[i];
        if(el.getAttribute('role')==='button')continue;
        el.setAttribute('role','button');
        el.setAttribute('tabindex','0');
      }
    }catch(e){logSwallowed("markRows",e)}
  }
  markRows();
  try{new MutationObserver(markRows).observe(document.body,{childList:true,subtree:true})}catch(e){logSwallowed("markRows",e)}
  document.body.addEventListener('keydown',function(e){
    if(e.key!=='Enter'&&e.key!==' '&&e.key!=='Spacebar')return;
    var el=e.target;
    if(!el||!el.getAttribute||el.getAttribute('role')!=='button')return;
    var tag=el.tagName;
    if(tag==='BUTTON'||tag==='INPUT'||tag==='SELECT'||tag==='TEXTAREA'||tag==='A')return;
    e.preventDefault();
    el.click();
  });
})();
/* ===== v185：持仓行就地展开内联明细（渲染后属性注入 + 事件委托，不改任何模板字符串） ===== */
/* 行上的 onclick="switchTab('data')" 写在模板里，我们不改模板：每次渲染后用属性注入把它摘掉，改由自己接管点击。
   行情刷新会重渲染 #pnlSummary，所以这里记住"当前展开的标的"，重渲染后自动恢复。 */
(function(){
  var host=document.getElementById('pnlSummary');
  if(!host)return;
  var openSym=null;

  var findRow=function(sym){
    var rows=host.querySelectorAll('.asset-row');
    for(var i=0;i<rows.length;i+=1){
      var s=rows[i].querySelector('.asset-identity strong');
      if(s&&String(s.textContent).trim()===sym)return rows[i];
    }
    return null;
  };

  var closeAll=function(){
    var panels=host.querySelectorAll('.hold-detail');
    for(var i=0;i<panels.length;i+=1)panels[i].parentNode.removeChild(panels[i]);
    var rows=host.querySelectorAll('.asset-row.is-open');
    for(var j=0;j<rows.length;j+=1){rows[j].classList.remove('is-open');rows[j].setAttribute('aria-expanded','false')}
  };

  var detailHtml=function(sym,row){
    var pack=computeHoldings(trades);
    var h=(pack&&pack.holdings&&pack.holdings[sym])||{shares:0,cost:0,realized:0};
    var shares=Number(h.shares)||0,cost=Number(h.cost)||0,realized=Number(h.realized)||0;
    var avg=shares>0?cost/shares:0;
    var price=Number(livePrices[sym])||0;
    var value=price>0?shares*price:0;
    var pnl=(price>0&&cost>0)?value-cost:null;
    var pct=pnl===null?null:pnl/cost*100;
    var target=Object.prototype.hasOwnProperty.call(LEG_STATE_KEY,sym)?legTargets()[sym]:null;
    var sh=Number(row.getAttribute('data-share'));
    var meta='占比 '+(isFinite(sh)?sh.toFixed(1):'—')+'%';
    if(target!=null&&isFinite(sh)){
      var tv=Number(target)*100;
      meta+=' · 目标 '+tv.toFixed(0)+'% · 偏离 '+(sh-tv>=0?'+':'')+(sh-tv).toFixed(1)+'%';
    }
    var pnlCls=pnl===null?'':(pnl>=0?'is-up':'is-down');
    var pnlVal=pnl===null?'<strong>—</strong>':('<div class="rd-tile-val-row"><strong class="'+(pnl>=0?'positive':'negative')+'">'+fmtPnLFull(pnl)+'</strong><span class="rd-chg-pill '+pnlCls+'">'+(pct>=0?'+':'')+pct.toFixed(2)+'%</span></div>');
    var realCls=realized>0?'positive':(realized<0?'negative':'');
    return ''
      +'<div class="rd-bento">'
      +'<div class="rd-tile is-private"><span class="rd-tile-label">持仓均价</span><strong>'+(avg>0?fmtQuote(avg):'—')+'</strong></div>'
      +'<div class="rd-tile"><span class="rd-tile-label">当前现价</span><strong>'+(price>0?fmtQuote(price):'—')+'</strong></div>'
      +'<div class="rd-tile is-private"><span class="rd-tile-label">浮动盈亏</span>'+pnlVal+'</div>'
      +'<div class="rd-tile is-private"><span class="rd-tile-label">已实现盈亏</span><strong class="'+realCls+'">'+fmtPnLFull(realized)+'</strong></div>'
      +'</div>'
      +'<div class="rd-source-row"><span>目标配置</span><b>'+fmtSepHtml(meta)+'</b></div>';
  };

  var openPanel=function(row,sym){
    var panel=document.createElement('div');
    panel.className='row-detail hold-detail';
    panel.id='holdDetail-'+sym;
    panel.innerHTML=detailHtml(sym,row);
    row.parentNode.insertBefore(panel,row.nextSibling);
    row.classList.add('is-open');
    row.setAttribute('aria-expanded','true');
    row.setAttribute('aria-controls',panel.id);
  };

  var afterRender=function(){
    var rows=host.querySelectorAll('.asset-row[onclick]');
    for(var i=0;i<rows.length;i+=1){
      rows[i].removeAttribute('onclick');
      if(!rows[i].hasAttribute('aria-expanded'))rows[i].setAttribute('aria-expanded','false');
    }
    if(!openSym)return;
    var row=findRow(openSym);
    if(!row)return;
    var nxt=row.nextElementSibling;
    if(nxt&&nxt.classList&&nxt.classList.contains('hold-detail'))return;
    openPanel(row,openSym);
  };

  afterRender();
  try{new MutationObserver(afterRender).observe(host,{childList:true})}catch(err){logSwallowed("initForceUpload",err)}

  host.addEventListener('click',function(e){
    var row=e.target&&e.target.closest?e.target.closest('.asset-row'):null;
    if(!row||!host.contains(row))return;
    var nxt=row.nextElementSibling;
    var wasOpen=!!(nxt&&nxt.classList&&nxt.classList.contains('hold-detail'));
    closeAll();
    if(wasOpen){openSym=null;return}
    var symEl=row.querySelector('.asset-identity strong');
    var sym=String(symEl?symEl.textContent:'').trim();
    if(!sym)return;
    openSym=sym;
    openPanel(row,sym);
  });
})();

/* ===== v190：策略工具（渲染 + 就地编辑，存进 state 走现有云同步） ===== */
(function(){
  var listIncome=document.getElementById('planIncomeList');
  var listExit=document.getElementById('planExitList');
  if(!listIncome&&!listExit)return;
  var DEFAULTS=PLAN_DEFAULTS;
  var WD=WD_FIELDS;
  var esc=escapeHtml;   // 和 render.js 的转义统一，去掉重复实现

  var readPlan=function(){return readPlanOf(state)};
  var writePlan=function(d){state.plan={income:d.income,exit:d.exit,wd:d.wd};saveState()};

  var applyWd=function(wd){
    WD.forEach(function(f){
      var el=document.getElementById(f[0]);
      if(!el)return;
      var v=wd[f[1]];
      if(!isFinite(v))return;
      el.value=v;
      var lab=document.getElementById('v'+f[0].slice(1));
      if(lab)lab.textContent=f[0].indexOf('Portfolio')>=0?fmt$(parseInt(el.value,10)):(parseFloat(el.value).toFixed(1)+'%');
    });
    try{updateWithdrawal()}catch(e){logSwallowed("initForceUpload",e)}
  };

  var renderAll=function(){
    var d=readPlan();
    if(listIncome){
      listIncome.innerHTML=d.income.map(function(r,i){
        return '<div class="plan-row">'
          +'<span class="plan-age" id="planAge'+(i+1)+'"></span>'
          +'<span class="plan-edit" contenteditable="true" role="textbox" aria-label="档位名称" data-plan="income" data-i="'+i+'" data-k="0">'+esc(r[0])+'</span>'
          +'<span class="plan-amt">'
          +'<span class="plan-edit is-num" contenteditable="true" role="textbox" aria-label="金额下限" data-plan="income" data-i="'+i+'" data-k="1">'+esc(r[1])+'</span>'
          +'<i>–</i>'
          +'<span class="plan-edit is-num" contenteditable="true" role="textbox" aria-label="金额上限" data-plan="income" data-i="'+i+'" data-k="2">'+esc(r[2])+'</span>'
          +'</span></div>';
      }).join('');
    }
    if(listExit){
      listExit.innerHTML=d.exit.map(function(v,i){
        return '<div class="plan-row is-exit">'
          +'<span class="plan-age" id="planExit'+(i+1)+'"></span>'
          +'<span class="plan-edit" contenteditable="true" role="textbox" aria-label="阶段动作" data-plan="exit" data-i="'+i+'" data-k="0">'+esc(v)+'</span>'
          +'</div>';
      }).join('');
    }
    try{updatePlanAges()}catch(e){logSwallowed("initForceUpload",e)}
    applyWd(d.wd);
  };

  // 就地编辑：失焦即存（回车结束编辑）
  document.addEventListener('focusout',function(e){
    var el=e.target;
    if(!el||!el.classList||!el.classList.contains('plan-edit'))return;
    var txt=String(el.textContent||'').replace(/\s+/g,' ').trim();
    var d=readPlan(),kind=el.getAttribute('data-plan'),i=Number(el.getAttribute('data-i')),k=Number(el.getAttribute('data-k'));
    var next=setPlanText(d,kind,i,k,txt);
    if(!next)return;
    el.textContent=txt;
    writePlan(next);
  });
  document.addEventListener('keydown',function(e){
    var el=e.target;
    if(!el||!el.classList||!el.classList.contains('plan-edit'))return;
    if(e.key==='Enter'){e.preventDefault();el.blur()}
  });
  // 提款模拟：滑杆松手即存
  WD.forEach(function(f){
    var el=document.getElementById(f[0]);
    if(!el)return;
    el.addEventListener('change',function(){
      var d=readPlan();
      d.wd[f[1]]=f[0].indexOf('Portfolio')>=0?parseInt(el.value,10):parseFloat(el.value);
      writePlan(d);
    });
  });
  // 恢复默认
  var rst=document.getElementById('planReset');
  if(rst)rst.addEventListener('click',function(e){
    e.stopPropagation();
    try{delete state.plan}catch(err){state.plan=null}
    saveState();
    renderAll();
    try{showToast('已恢复出厂默认')}catch(err){logSwallowed("initForceUpload",err)}
  });
  // 每次展开都按最新 state 重渲染（云端同步过来的值也能刷新）
  var gh=document.querySelector('#strategyTools>.collapsible-header');
  if(gh)gh.addEventListener('click',function(){setTimeout(renderAll,0)});

  renderAll();
  // state 由应用自己的启动流程装载，可能晚于我这段执行：就绪后再同步一次（幂等）
  var lateSync=function(){try{renderAll()}catch(e){logSwallowed("initForceUpload",e)}};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',lateSync);
  window.addEventListener('load',lateSync);
  setTimeout(lateSync,700);
})();

/* ===== v196：成分股行没有行情时也能点开（v225：管理入口改到卡头「⋯」菜单） ===== */
(function(){
  // 成分股行：没有行情数据也能展开（名称 / 榜单权重 / 穿透金额 / 加入观察）
  document.addEventListener('click',function(e){
    var row=e.target&&e.target.closest?e.target.closest('#holdingsCard .hold-row'):null;
    if(!row)return;
    var symEl=row.querySelector('.hold-sym');
    var sym=String(symEl&&symEl.childNodes[0]?symEl.childNodes[0].textContent:'').trim();
    if(!sym)return;
    if(watchQuotes[sym])return;            // 有行情时沿用原有详情
    e.preventDefault();
    e.stopPropagation();
    var nxt=row.nextElementSibling;
    if(nxt&&nxt.classList&&nxt.classList.contains('row-detail')){nxt.remove();return}
    var olds=document.querySelectorAll('#holdingsCard .row-detail');
    for(var i=0;i<olds.length;i+=1)olds[i].remove();
    var weight=(symEl.querySelector('small')||{}).textContent||'—';
    var name=row.getAttribute('data-name')||'';
    var amt=(row.querySelector('.hold-price')||{}).textContent||'';
    var inList=false;
    for(var k=0;k<watchList.length;k+=1){if(watchList[k]&&watchList[k].sym===sym){inList=true;break}}
    var d=document.createElement('div');
    d.className='row-detail';
    d.innerHTML='<div class="rd-top"><span class="rd-sym">'+escapeHtml(sym)+'</span><span class="rd-price">'+escapeHtml(amt)+'</span></div>'
      +(name?'<div class="rd-sub">'+escapeHtml(name)+'</div>':'')
      +'<div class="row-detail-grid"><span>榜单权重</span><strong>'+escapeHtml(weight)+'</strong></div>'
      +'<div class="rd-meta">'+(inList?'已在观察列表':'<button type="button" class="btn btn-out btn-sm" data-watch-add="'+escapeHtml(sym)+'">加入观察</button>')+'</div>';
    row.after(d);
  },true);
  // 「加入观察」
  document.addEventListener('click',function(e){
    var b=e.target&&e.target.closest?e.target.closest('[data-watch-add]'):null;
    if(!b)return;
    e.preventDefault();
    e.stopPropagation();
    var sym=b.getAttribute('data-watch-add');
    try{
      var next=addWatch(watchList,sym);
      if(next&&next.length!==watchList.length){saveWatch(next);refreshMarket(true);showToast(sym+' 已加入观察列表')}
      else showToast(sym+' 已在观察列表中');
    }catch(err){logSwallowed("initForceUpload",err)}
  },true);
})();

/* ===== v199：观察列表升级（持仓/关注分组 · 英文全名 · 迷你走势 · 决策向详情） ===== */
(function(){
  var host=document.getElementById('watchRows');
  if(!host)return;
  var KEY='wealth_watch_group_open';
  var FALLBACK=FALLBACK_NAMES;
  var busy=false,mo=null;
  var heldShares=function(sym){var n=0;for(var i=0;i<trades.length;i+=1){if(trades[i]&&trades[i].symbol===sym)n+=Number(trades[i].shares)||0}return n};
  /* 持仓归属由 watch.js 统一决定；现货和 ETF 即使同名也不互相冒充。 */
  var HELD_OF=WATCH_HELD_OF;
  var heldSharesFor=function(sym){var src=resolveHeldSymbol(sym);return src?heldShares(src):0};
  var priceOf=function(sym){return quotePrice(watchQuotes[sym],livePrices[sym],readPriceCache()[sym])};
  /* 本地行情缓存按归属代码读取，缺失时安全回落。 */
  var dataSym=function(sym){return resolveHeldSymbol(sym)};
  var histOf=function(sym){return historyOf(readPriceCache(),dataSym(sym))};
  var hiOf=function(sym){return hi52Of(readPriceCache(),dataSym(sym),watchQuotes[sym])};
  /* 加密标的：接口只给"现货"这种中文标签，这里补英文全名并标注现货。 */
  /* 加密全名（后端给 crypto:true 的行情会自动补" · 现货"；这里只把品牌名写准） */
  var CRYPTO_NAME=CRYPTO_NAMES;
  var cleanName=function(sym,q){return cleanNameOf(sym,q)};

  var weightIn=function(sym){
    var out=[];
    Object.keys(holdingsData||{}).forEach(function(etf){
      var list=(holdingsData[etf]&&holdingsData[etf].list)||[];
      for(var i=0;i<list.length;i+=1){if(list[i]&&list[i].sym===sym){out.push(etf+' '+Number(list[i].weight).toFixed(2)+'%');break}}
    });
    return out.join(' + ');
  };
  var buildGroup=function(title,rows,collapsible){
    var g=document.createElement('div');g.className='watch-group';
    var head=document.createElement('button');head.type='button';head.className='watch-group-head';
    head.innerHTML='<span class="wg-name">'+title+'</span><span class="wg-count">'+rows.length+'</span>'+(collapsible?'<span class="watch-group-toggle">展开<b class="watch-group-arrow" aria-hidden="true">▾</b></span>':'');
    var body=document.createElement('div');body.className='watch-group-body';
    for(var i=0;i<rows.length;i+=1)body.appendChild(rows[i]);
    g.appendChild(head);g.appendChild(body);
    if(collapsible){
      var open=false;try{open=readRaw(KEY)==='1'}catch(e){logSwallowed("initForceUpload",e)}
      body.classList.toggle('is-collapsed',!open);
      head.classList.toggle('is-open',open);
      head.setAttribute('aria-expanded',open?'true':'false');
      head.addEventListener('click',function(){
        var collapsed=!body.classList.contains('is-collapsed');
        body.classList.toggle('is-collapsed',collapsed);
        head.classList.toggle('is-open',!collapsed);
        head.setAttribute('aria-expanded',collapsed?'false':'true');
        var tg=head.querySelector('.watch-group-toggle');
        if(tg)tg.innerHTML=(collapsed?'展开':'收起')+'<b class="watch-group-arrow" aria-hidden="true">▾</b>';
        try{LS.setItem(KEY,collapsed?'0':'1')}catch(e){logSwallowed("initForceUpload",e)}
      });
    }
    return g;
  };
  var enhance=function(){
    if(busy)return;
    busy=true;
    if(mo)try{mo.disconnect()}catch(e){logSwallowed("initForceUpload",e)}
    try{
      var rows=[].slice.call(host.querySelectorAll('.watch-row'));
      if(!rows.length)return;
      rows.forEach(function(r){   // 补 data-sym
        var s=r.querySelector('.watch-sym');
        var sym=r.getAttribute('data-sym')||(s&&s.firstChild?String(s.firstChild.textContent).trim():'');
        if(sym)r.setAttribute('data-sym',sym);
      });
      var groups=splitByHolding(rows,function(r){var sym=r.getAttribute('data-sym');return sym?heldSharesFor(sym)*priceOf(sym):0},function(r){var sym=r.getAttribute('data-sym');return !!sym&&heldSharesFor(sym)>0});
      var held=groups.held,watch=groups.watch,total=groups.total;
      rows.forEach(function(r){
        var sym=r.getAttribute('data-sym');
        if(!sym)return;
        var priceEl=r.querySelector('.watch-price'),chgEl=r.querySelector('.watch-chg');
        var priceHTML=priceEl?priceEl.outerHTML:'<span class="watch-price">—</span>';
        var chgHTML=chgEl?chgEl.outerHTML:'<span class="watch-chg is-flat">—</span>';
        var sh=heldSharesFor(sym),p=priceOf(sym),spark=sparklinePath(histOf(sym)),/* 走势图的方向 = 同一行显示的涨跌（来自 chgEl 的 is-up/is-down），不另算一套： 以前按'近一月历史首末'算，会出现'当天 +1.00% 是绿的、走势图却是红的'（SMH 月线向下时就撞上） */_dir=chgEl?(chgEl.classList.contains('is-up')?' is-up':chgEl.classList.contains('is-down')?' is-down':''):'';
        var nm=cleanName(sym,watchQuotes[sym]);
        var sub=compactWatchName(sym,nm);   // 持有/占比在点开的详情里，行内只留精简名称
        r.className='watch-row'+(sh>0?' is-held':'')+(sym===marketSymbol?' is-selected':'');
        r.setAttribute('data-hold-value',String(Math.round(sh*p)));
        r.setAttribute('data-share',total>0?(sh*p/total*100).toFixed(1):'0.0');
        r.innerHTML='<span class="watch-sym">'+brandBadgeHTML(sym,{accent:symColor(sym)})
          +'<span class="watch-name">'+escapeHtml(sym)+'</span>'
          +(sub?'<small>'+fmtSepHtml(sub)+'</small>':'')+'</span>'
          +(spark?'<span class="watch-spark'+_dir+'"><svg viewBox="0 0 58 20" preserveAspectRatio="none" aria-hidden="true"><path d="'+spark+'"/></svg></span>':'')
          +'<span class="watch-quote">'+priceHTML+chgHTML+'</span>';
        
      });
      var frag=document.createDocumentFragment();
      if(held.length)frag.appendChild(buildGroup('持仓',held,false));
      if(watch.length)frag.appendChild(buildGroup('关注',watch,true));
      host.textContent='';
      host.appendChild(frag);
    }catch(e){logSwallowed("initForceUpload",e)}finally{busy=false;if(mo)try{mo.observe(host,{childList:true})}catch(e){logSwallowed("initForceUpload",e)}}
  };
  try{mo=new MutationObserver(function(){setTimeout(enhance,0)});mo.observe(host,{childList:true})}catch(e){logSwallowed("initForceUpload",e)}
  enhance();

  // ④-0 观察行 → 选中该标的，下方趋势图跟着切
  // 用 document 的捕获阶段：行上的详情处理器会 stopPropagation，冒泡阶段收不到。
  if (!window.__watchSelectBound) {
    window.__watchSelectBound = true;
    document.addEventListener('click', function (e) {
      var row = e.target && e.target.closest ? e.target.closest('#watchRows .watch-row') : null;
      if (!row) return;
      var sym = row.getAttribute('data-sym') || '';
      if (!sym) return;
      /* 趋势图只覆盖核心三只 ETF；其它观察行仍然打开自己的行详情，不切换趋势 */
      if (CORE_SYMBOLS.indexOf(sym) < 0) return;
      marketSymbol = sym;
      var all = document.querySelectorAll('#watchRows .watch-row');
      for (var wi = 0; wi < all.length; wi += 1) all[wi].classList.toggle('is-selected', all[wi] === row);
      try { renderMarketTrend(); refreshMarketTrend(false); } catch (err) { logSwallowed('watchSelect', err); }
    }, true);
  }
  // ④ 决策向详情：持有 → 成本/浮动；未持有 → 穿透敞口；都带 52 周位置条（无动作按钮）
  host.addEventListener('click',function(e){
    var row=e.target&&e.target.closest?e.target.closest('.watch-row'):null;
    if(!row)return;
    e.preventDefault();
    e.stopPropagation();
    var nxt=row.nextElementSibling;
    if(nxt&&nxt.classList&&nxt.classList.contains('row-detail')){nxt.remove();return}
    var olds=host.querySelectorAll('.row-detail');
    for(var oi=0;oi<olds.length;oi+=1)olds[oi].remove();
    var sym=row.getAttribute('data-sym')||'';
    var q=watchQuotes[sym]||{};
    var sh=heldSharesFor(sym),p=priceOf(sym),hi=hiOf(sym);
    var prev=Number((q&&q.prevClose)||0)||0;
    var priceTxt=(row.querySelector('.watch-price')||{}).textContent||'—';
    /* 实时重算（不读行上的快照：行情未加载完时打开会看到 $0.00） */
    var total=0;
    ETF_SYMS.forEach(function(s){var n=heldShares(s);if(n>0)total+=n*priceOf(s)});
    var holdVal=sh*p;
    var share=total>0?(holdVal/total*100).toFixed(1):'';
    var costSym=Object.prototype.hasOwnProperty.call(HELD_OF,sym)?HELD_OF[sym]:sym;
    var pack=costSym?computeHoldings(trades):null;
    var h=(pack&&pack.holdings&&pack.holdings[costSym])||null;
    var avg=(h&&h.shares>0)?h.cost/h.shares:0;
    var pnl=(h&&avg>0&&p>0)?(p-avg)*h.shares:null;
    var pnlPct=(pnl!==null&&h.cost>0)?pnl/h.cost*100:null;
    var direct=sh>0;
    var indirect=0,srcs=[];
    /* v442：QQQM 是 50% 的核心腿，间接持有必须把它算进去（原来只算 VGT/SMH） */
    ETF_SYMS.forEach(function(etf){
      var esh=heldShares(etf),ep=priceOf(etf);
      if(!(esh>0&&ep>0))return;
      var list=(holdingsData[etf]&&holdingsData[etf].list)||[];
      for(var i=0;i<list.length;i+=1){
        if(list[i]&&list[i].sym===sym){
          var w=Number(list[i].weight)||0;
          indirect+=esh*ep*w/100;
          srcs.push(etf+' '+w.toFixed(2)+'%');
          break;
        }
      }
    });
    var mine='';   // 先攒「与我有关」的 Bento 信息格，空了就整区不显示
    if(direct){
      var holdSub=(Math.round(sh*100)/100).toFixed(2)+' 股'+(share?' · 占比 '+share+'%':'');
      mine+='<div class="rd-tile is-wide is-private"><div class="rd-tile-head"><span class="rd-tile-label">持有市值</span><span class="rd-tile-sub">'+fmtSepHtml(holdSub)+'</span></div><strong>'+fmtFull(holdVal)+'</strong></div>';
      if(avg>0)mine+='<div class="rd-tile is-private'+(pnl===null?' is-wide':'')+'"><span class="rd-tile-label">持仓均价</span><strong>'+fmtQuote(avg)+'</strong></div>';
      if(pnl!==null)mine+='<div class="rd-tile is-private'+(avg>0?'':' is-wide')+'"><span class="rd-tile-label">浮动盈亏</span><div class="rd-tile-val-row"><strong class="'+(pnl>=0?'positive':'negative')+'">'+fmtPnLFull(pnl)+'</strong><span class="rd-chg-pill '+(pnl>=0?'is-up':'is-down')+'">'+(pnlPct>=0?'+':'')+pnlPct.toFixed(2)+'%</span></div></div>';
    }else if(indirect>0){
      mine+='<div class="rd-tile is-wide is-private"><div class="rd-tile-head"><span class="rd-tile-label">间接穿透持有</span><span class="rd-tile-sub">'+escapeHtml(srcs.join(' + '))+'</span></div><strong>≈ '+fmtFull(Math.round(indirect))+'</strong></div>';
    }
    var gap=(hi>0&&p>0)?((p-hi)/hi*100):null;
    var html='';
    if(mine)html+='<div class="rd-sec">与我有关</div><div class="rd-bento">'+mine+'</div>';
    var mkt='<div class="rd-tile"><span class="rd-tile-label">'+capLabelFor(sym)+'</span>'+capCellHTML(sym)+'</div>';
    if(prev>0&&p>0){
      var chgAmt=p-prev,chgPctVal=(chgAmt/prev)*100;
      mkt+='<div class="rd-tile"><span class="rd-tile-label">昨日收盘</span><strong>'+fmtFull(prev)+'</strong></div>';
      mkt+='<div class="rd-tile"><span class="rd-tile-label">今日涨跌</span><div class="rd-tile-val-row"><strong class="'+(chgAmt>=0?'positive':'negative')+'">'+(chgAmt>=0?'+':'-')+fmtFull(Math.abs(chgAmt))+'</strong><span class="rd-chg-pill '+(chgAmt>=0?'is-up':'is-down')+'">'+(chgPctVal>=0?'+':'')+chgPctVal.toFixed(2)+'%</span></div></div>';
    }
    if(gap!==null){
      mkt+='<div class="rd-tile"><span class="rd-tile-label">距 52 周高点</span><div class="rd-tile-val-row"><strong>'+(gap>=0?'+':'')+gap.toFixed(1)+'%</strong><span class="rd-tile-sub">高 '+fmtFull(hi)+'</span></div></div>';
    }else{
      mkt+='<div class="rd-tile"><span class="rd-tile-label">52 周高点</span><strong>暂无数据</strong></div>';
    }
    html+='<div class="rd-sec">市场位置</div><div class="rd-bento">'+mkt+'</div>';
    var bar='';
    if(gap!==null){
      var fill=Math.max(2,Math.min(100,p/hi*100));
      bar='<div class="watch-range"><i style="width:'+fill.toFixed(1)+'%"></i><b style="left:'+fill.toFixed(1)+'%"></b></div>';
    }
    var d=document.createElement('div');
    d.className='row-detail watch-detail';
    d.innerHTML=html+bar;
    row.after(d);ensureCap(sym,function(){updateCapCells(sym)});
  },true);
})();

/* ===== v215：观察列表搜索（代码 / 英文名 / 中文别名；搜不到用行情接口按代码兜底） ===== */
(function(){
  var card=document.getElementById('watchCard'),host=document.getElementById('watchRows');
  if(!card||!host)return;
  var btn=document.getElementById('btnWatchAddOpen');
  var panel=document.createElement('div');
  panel.className='watch-search';panel.id='watchSearchPanel';panel.hidden=true;
  var head=document.createElement('div');head.className='watch-search-head';
  var input=document.createElement('input');
  input.id='watchSearchInput';input.className='settings-input';input.type='search';
  input.placeholder='代码或名称，如 NVDA / 英伟达';input.setAttribute('aria-label','搜索标的');
  var close=document.createElement('button');
  close.type='button';close.className='btn btn-out btn-sm';close.id='watchSearchClose';close.textContent='关闭';
  head.appendChild(input);head.appendChild(close);
  var list=document.createElement('div');list.className='watch-search-list';list.id='watchSearchList';
  panel.appendChild(head);panel.appendChild(list);
  var manage=document.getElementById('watchManage');
  card.insertBefore(panel,manage||host);
  var extra={};
  /* 内置名单：S&P 100 ∪ 纳斯达克100 共 167 条（解析自维基百科成分表的「代码列 + 公司列」） */
  /* 名单内按代码/名称都能搜到；名单外用「按代码查询」兜底（加密纯代码即可，自动按 CODE-USD 解析） */
  function inList(sym){for(var i=0;i<watchList.length;i+=1){if(watchList[i]&&watchList[i].sym===sym)return true}return false}
  function priceOf2(sym){return searchRowPrice(watchQuotes[sym]||extra[sym])}
  function mkRow(sym,name){
    var t=priceOf2(sym),has=inList(sym),row=document.createElement('div');
    row.className='watch-search-row';row.insertAdjacentHTML('afterbegin',brandBadgeHTML(sym,{accent:symColor(sym)}));
    var a=document.createElement('span');a.className='wsr-sym';a.textContent=sym;
    var b=document.createElement('span');b.className='wsr-name';b.textContent=name||'';
    var c=document.createElement('span');c.className='wsr-price';c.textContent=t.p;
    var d=document.createElement('span');d.className='wsr-chg is-'+t.cls;d.textContent=t.c;
    var e2=document.createElement('button');
    e2.type='button';e2.className='btn btn-out btn-sm';e2.setAttribute('data-sym',sym);
    e2.textContent=has?'已在 ✓':'+ 加入';
    e2.addEventListener('click',function(){toggle(sym)});
    row.setAttribute('data-sym',sym);
    row.appendChild(a);row.appendChild(b);row.appendChild(c);row.appendChild(d);row.appendChild(e2);
    return row;
  }
  function baseUrl(){return (syncCfg&&syncCfg.url?syncCfg.url:location.origin).replace(/\/$/,'')}
  var hydratedKey='';
  /* 结果行只要有没行情的，就批量拉一次（最多 8 条，远低于接口 40 上限），拿到后重绘 */
  function hydrate(){
    var rows=list.querySelectorAll('.watch-search-row[data-sym]'),need=[];
    for(var i=0;i<rows.length;i+=1){var s=rows[i].getAttribute('data-sym');if(!(watchQuotes[s]||extra[s])&&need.indexOf(s)<0)need.push(s)}
    if(!need.length)return;
    var key=need.join(',');
    if(hydratedKey===key)return;
    hydratedKey=key;
    fetchWithTimeout(baseUrl()+'/api/quotes?symbols='+encodeURIComponent(key)).then(function(r){return r.ok?r.json():null}).then(function(j){
      if(j&&j.quotes){for(var k in j.quotes)extra[k]=j.quotes[k]}
      render(input.value);
    }).catch(function(){});
  }
  function render(q){
    q=String(q||'').trim().toLowerCase();
    list.textContent='';
    if(!q){var em=document.createElement('div');em.className='table-empty';em.textContent='输入代码或名称开始搜索';list.appendChild(em);return}
    var hits=searchSymbols(q);
    
    if(hits.length){hits.forEach(function(it){list.appendChild(mkRow(it[0],it[1]))});hydrate();return}
    var code=q.toUpperCase();
    if(inList(code)){list.appendChild(mkRow(code,'已在观察列表'));hydrate();return}
    var qr=document.createElement('div');qr.className='watch-search-row';qr.insertAdjacentHTML('afterbegin',brandBadgeHTML(code,{accent:symColor(code)}));
    var s1=document.createElement('span');s1.className='wsr-sym';s1.textContent=code;
    var s2=document.createElement('span');s2.className='wsr-name';s2.textContent='未收录，点右侧按代码查询行情';
    var qb=document.createElement('button');qb.type='button';qb.className='btn btn-out btn-sm';qb.textContent='查询';
    qb.addEventListener('click',function(){query(code)});
    qr.appendChild(s1);qr.appendChild(s2);qr.appendChild(qb);list.appendChild(qr);
  }
  function toggle(sym){
    try{
      if(inList(sym)){saveWatch(removeWatch(watchList,sym));showToast(sym+' 已移出观察列表')}
      else{var next=addWatch(watchList,sym);if(next&&next.length!==watchList.length){saveWatch(next);refreshMarket(true);showToast(sym+' 已加入观察列表')}else showToast(sym+' 已在观察列表中')}
      render(input.value);
    }catch(e){logSwallowed("toggle",e)}
  }
  function query(code){
    var base=baseUrl();
    list.textContent='';
    var em=document.createElement('div');em.className='table-empty';em.textContent='查询中';list.appendChild(em);
    fetchWithTimeout(base+'/api/quotes?symbols='+encodeURIComponent(code)).then(function(r){return r.ok?r.json():null}).then(function(j){
      var q=j&&j.quotes?j.quotes[code]:null;
      list.textContent='';
      if(!q){var e3=document.createElement('div');e3.className='table-empty';e3.textContent='没有找到 '+code+' 的行情（代码可能不存在）';list.appendChild(e3);return}
      extra[code]=q;list.appendChild(mkRow(code,q.name||code));
    }).catch(function(){list.textContent='';var e4=document.createElement('div');e4.className='table-empty';e4.textContent='查询失败，请稍后再试';list.appendChild(e4)});
  }
  btn.addEventListener('click',function(){
    panel.hidden=!panel.hidden;btn.setAttribute('aria-expanded',String(!panel.hidden));btn.classList.toggle('is-open',!panel.hidden);
    if(!panel.hidden){var mm=document.getElementById('watchMenu');if(mm)mm.hidden=true;var mb2=document.getElementById('btnWatchMore');if(mb2)mb2.setAttribute('aria-expanded','false');render(input.value);input.focus()}
  });
  close.addEventListener('click',function(){panel.hidden=true;btn.classList.remove('is-open')});
  var timer=null;
  input.addEventListener('input',function(){clearTimeout(timer);timer=setTimeout(function(){render(input.value)},150)});
  input.addEventListener('keydown',function(e){
    if(e.key!=='Enter')return;
    e.preventDefault();
    var t=String(input.value||'').trim().toUpperCase();
    if(t&&!inList(t))query(t);
  });
  render('');
})();


/* ===== 账号：改密码 / 管理用户（仅主账号）/ 退出登录 ===== */
function accountRequest(method, body, path) {
  return fetchWithTimeout(path || '/api/accounts', { method: method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
    .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { status: r.status, body: j }; }); });
}
function fmtAccTime(ts) {
  if (!ts) return '—';
  try { return new Date(ts).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (e) { return '—'; }
}
function accEsc(text) { return escapeHtml(String(text == null ? '' : text)); }
function renderAccountPanel(info) {
  var cur = document.getElementById('accountCurrent');
  var list = document.getElementById('accountListBox');
  var me = info && info.me;
  if (cur) cur.textContent = me ? ('当前账号：' + me.username + (me.role === 'owner' ? '（主账号）' : '')) : '未取到账号信息';
  var isOwner = !!(me && me.role === 'owner');
  // 非主账号：把「管理用户」这一行入口藏掉（服务端同样会拒，这里只是不让他点了白跑）
  var usersRow = document.getElementById('menuUsersRow');
  if (usersRow) usersRow.hidden = !isOwner;
  if (!list || !isOwner) return;
  list.innerHTML = (info.accounts || []).map(function (a) {
    var self = Number(a.id) === Number(me.id);
    return '<div class="acc-row' + (a.disabled ? ' is-off' : '') + '" data-acc-id="' + a.id + '">'
      + '<span class="acc-name">' + accEsc(a.username) + (self ? '<em>我</em>' : '') + (a.disabled ? '<em>已禁用</em>' : '') + '</span>'
      + '<span class="acc-meta">' + a.keys + ' 行<span class="ui-sep" aria-hidden="true"></span>最近登录 ' + fmtAccTime(a.lastSeenAt) + '</span>'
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
function downloadJson(name, obj) {
  try {
    var blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1500);
  } catch (e) { logSwallowed('downloadJson', e); }
}
function setAccStatus(text, id) {
  var el = document.getElementById(id || 'accountStatus');
  if (el) el.textContent = text || '';
}
/* 活动记录：主账号看到所有人的，成员只看到自己的（服务端已经按权限过滤） */
function activityText(ev) {
  var kind = ev.kind === 'login' ? '登录' : (ev.kind === 'sync' ? '同步' : '管理');
  var detail = ev.detail || '';
  return '<div class="acc-ev"><span class="acc-ev-time">' + fmtAccTime(ev.ts) + '</span>'
    + '<span class="acc-ev-kind">' + kind + '</span>'
    + '<span class="acc-ev-text">' + fmtSepHtml(detail) + '</span></div>';
}
function loadActivity() {
  var box = document.getElementById('accountActivity');
  if (!box) return;
  fetchWithTimeout('/api/activity?limit=30').then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
    if (!j || !j.ok) { box.textContent = '暂时读不到活动记录'; return; }
    if (!j.events.length) { box.textContent = '还没有记录'; return; }
    var scope = j.scope === 'all' ? '（全部账号）' : '（仅自己）';
    box.innerHTML = j.events.map(function (ev) {
      var who = j.scope === 'all' ? '<span class="acc-ev-who">' + accEsc(ev.username) + '</span>' : '';
      return activityText(ev).replace('<span class="acc-ev-time">', who + '<span class="acc-ev-time">');
    }).join('') + '<div class="acc-ev-note">显示最近 30 条' + scope + '</div>';
  }).catch(function () { box.textContent = '暂时读不到活动记录'; });
}
/* 本机残留：同一台设备登过别的账号时会留下 u<id>: 前缀的数据 */
function otherLocalNamespaces() {
  var mine = storageNamespace();
  var found = {};
  try {
    for (var i = 0; i < localStorage.length; i += 1) {
      var key = localStorage.key(i);
      var m = key && key.match(/^(u\d+):/);
      if (!m || m[1] + ':' === mine) continue;
      var ns = m[1];
      found[ns] = (found[ns] || 0) + 1;
    }
  } catch (e) { logSwallowed('otherLocalNamespaces', e); }
  return found;
}
function scanLocalLeftovers() {
  var info = document.getElementById('localInfo');
  var btn = document.getElementById('accountCleanLocal');
  var found = otherLocalNamespaces();
  var names = Object.keys(found);
  var total = 0;
  names.forEach(function (ns) { total += found[ns]; });
  if (info) info.textContent = names.length ? ('本机还留着 ' + names.length + ' 个其它账号的数据（共 ' + total + ' 项）') : '本机没有其它账号的残留';
  if (btn) btn.disabled = !names.length;
}
function cleanOtherLocalData() {
  var found = otherLocalNamespaces();
  var names = Object.keys(found);
  if (!names.length) { setAccStatus('没有需要清理的数据', 'localStatus'); return; }
  var total = 0;
  names.forEach(function (ns) { total += found[ns]; });
  showApproval({
    title: '清理本机其它账号的数据',
    message: '会删掉本机上 ' + names.length + ' 个其它账号的本地缓存（共 ' + total + ' 项）。云端数据不受影响，那些账号下次在自己设备上登录会自动重新拉取。',
    confirmText: '清理',
    onConfirm: function () {
      var removed = 0;
      try {
        for (var i = localStorage.length - 1; i >= 0; i -= 1) {
          var key = localStorage.key(i);
          var m = key && key.match(/^(u\d+):/);
          if (m && m[1] + ':' !== storageNamespace()) { localStorage.removeItem(key); removed += 1; }
        }
      } catch (e) { logSwallowed('cleanOtherLocalData', e); }
      setAccStatus('已清理 ' + removed + ' 项', 'localStatus');
      scanLocalLeftovers();
    },
  });
}
function initAccountPanel() {
  var createBtn = document.getElementById('accountCreateBtn');
  if (createBtn) createBtn.addEventListener('click', function () {
    var u = String((document.getElementById('accountNewUser') || {}).value || '').trim().toLowerCase();
    var p = String((document.getElementById('accountNewPass') || {}).value || '');
    if (!/^[a-z][a-z0-9._-]{2,31}$/.test(u)) { setAccStatus('用户名要英文小写字母开头，3-32 位，可含数字 . _ -'); return; }
    if (p.length < 6) { setAccStatus('密码至少 6 位'); return; }
    createBtn.disabled = true; setAccStatus('正在创建…');
    accountRequest('POST', { username: u, password: p }).then(function (res) {
      createBtn.disabled = false;
      if (res.status === 200 && res.body && res.body.ok) {
        setAccStatus('已创建 ' + u + ' —— 用它登录即可，数据完全独立');
        var pw = document.getElementById('accountNewPass'); if (pw) pw.value = '';
        var nu = document.getElementById('accountNewUser'); if (nu) nu.value = '';
        loadAccounts();
      } else {
        var map = { 'username taken': '这个用户名已被占用', 'invalid username': '用户名格式不对', 'password too short': '密码至少 6 位', forbidden: '只有主账号能加人' };
        var code = (res.body && res.body.error) || res.status;
        setAccStatus(map[code] || ('创建失败：' + code));
      }
    }, function () { createBtn.disabled = false; setAccStatus('网络错误，请重试'); });
  });
  var passBtn = document.getElementById('accountPassBtn');
  if (passBtn) passBtn.addEventListener('click', function () {
    var cur = String((document.getElementById('accountCurPass') || {}).value || '');
    var next = String((document.getElementById('accountNewPassSelf') || {}).value || '');
    if (!cur) { setAccStatus('请输入当前密码', 'accountPassStatus'); return; }
    if (next.length < 6) { setAccStatus('新密码至少 6 位', 'accountPassStatus'); return; }
    passBtn.disabled = true; setAccStatus('正在保存…', 'accountPassStatus');
    accountRequest('POST', { current: cur, next: next }, '/api/me/password').then(function (res) {
      passBtn.disabled = false;
      if (res.status === 200 && res.body && res.body.ok) {
        setAccStatus('密码已更新（其它设备上的旧登录已失效）', 'accountPassStatus');
        var a = document.getElementById('accountCurPass'); if (a) a.value = '';
        var b = document.getElementById('accountNewPassSelf'); if (b) b.value = '';
      } else {
        setAccStatus((res.body && res.body.error) === 'wrong password' ? '当前密码不对' : '改密码失败：' + ((res.body && res.body.error) || res.status), 'accountPassStatus');
      }
    }, function () { passBtn.disabled = false; setAccStatus('网络错误，请重试', 'accountPassStatus'); });
  });
  var listBox = document.getElementById('accountListBox');
  if (listBox) listBox.addEventListener('click', function (e) {
    var btn = e.target && e.target.closest ? e.target.closest('[data-acc-act]') : null;
    if (!btn) return;
    var row = btn.closest('[data-acc-id]');
    if (!row) return;
    var id = row.getAttribute('data-acc-id');
    var act = btn.getAttribute('data-acc-act');
    var actions = row.querySelector('[data-acc-actions]');
    if (act === 'reset') {
      actions.innerHTML = '<input type="password" class="acc-inline" placeholder="新密码（≥6 位）"><button type="button" data-acc-act="reset-ok">确定</button><button type="button" data-acc-act="cancel">取消</button>';
      return;
    }
    if (act === 'cancel') { loadAccounts(); return; }
    if (act === 'reset-ok') {
      var val = String((row.querySelector('.acc-inline') || {}).value || '');
      if (val.length < 6) { setAccStatus('密码至少 6 位'); return; }
      setAccStatus('正在重置…');
      accountRequest('PATCH', { password: val }, '/api/accounts/' + id).then(function (res) {
        if (res.status === 200 && res.body && res.body.ok) { setAccStatus('已重置该账号的密码，旧设备上的登录已失效'); loadAccounts(); }
        else setAccStatus('重置失败：' + ((res.body && res.body.error) || res.status));
      }, function () { setAccStatus('网络错误'); });
      return;
    }
    if (act === 'toggle') {
      var turnOff = btn.textContent === '禁用';
      accountRequest('PATCH', { disabled: turnOff }, '/api/accounts/' + id).then(function (res) {
        if (res.status === 200 && res.body && res.body.ok) { setAccStatus(turnOff ? '已禁用（数据保留）' : '已启用'); loadAccounts(); }
        else setAccStatus('操作失败：' + ((res.body && res.body.error) || res.status));
      }, function () { setAccStatus('网络错误'); });
      return;
    }
    if (act === 'delete') {
      var name = (row.querySelector('.acc-name') || {}).textContent || '';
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
      return;
    }
  });
  var out = document.getElementById('accountLogoutBtn');
  if (out) out.addEventListener('click', logoutNow);
  var cleanBtn = document.getElementById('accountCleanLocal');
  if (cleanBtn) cleanBtn.addEventListener('click', cleanOtherLocalData);
  var entry = document.getElementById('sbSettingsEntry');
  if (entry) entry.addEventListener('click', function () { setTimeout(function () { loadAccounts(); loadActivity(); scanLocalLeftovers(); }, 80); });
  loadAccounts();
  loadActivity();
  scanLocalLeftovers();
}
initAccountPanel();
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initF7Shell);else initF7Shell();

/* 开屏动画收尾：App 已经把内容渲染出来了，再让开屏淡出 */
(function bootSplashOut(){var el=document.getElementById('bootSplash');if(!el)return;var t0=window.__bootAt||Date.now();var wait=Math.max(0,1500-(Date.now()-t0));setTimeout(function(){el.classList.add('is-gone');setTimeout(function(){if(el.parentNode)el.parentNode.removeChild(el)},380)},wait)})();
