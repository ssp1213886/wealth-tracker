// 观察列表（含 ETF 前十大构成股）的"视图与交互"层：
// 行情行渲染、管理面板、排序、更多菜单、刷新触发、行内详情（穿透敞口）。
// v249 从 index.js 抽出（行为完全一致）：状态与网络仍在 index.js，通过 configureWatchUI 注入。

import { toWatchRows, toHoldingRows, toExposureRows, toggleWatch, moveWatch, removeWatch, normalizeWatchlist } from './watch.js';
import { exposureCompanyInfo } from './watch-view.js';
import { concentrationSummary, concentrationHtml } from './concentration.js';
import { escapeHtml } from './render.js';
import { fmtCompact, fmtQuote, currencySymbol, displayMoney } from './util.js';
import { syncClockText } from './sync-view.js';
import { logSwallowed, sparklinePath } from './util.js';
import { brandBadgeHTML } from './brand-mark.js';
import { KEYS, readRaw , LS } from './store.js';
import { HOME_TIME_ZONE } from './time.js';
import { CORE_SYMBOLS, ETF_NAMES } from './portfolio-config.js';

/**
 * 宿主接口（index.js 注入）：
 *   状态用 getter —— 每次读的都是最新值（拉取/同步会整体替换它们）；
 *   写操作是回调 —— saveWatch 负责落库 + 标脏推送，refreshMarket 负责抓行情，showToast 负责报错。
 */
let S = {
  watchList: [], watchQuotes: {}, holdingsData: {},
  watchFetchedAt: 0, watchInvalid: [], watchMissing: [], ETF_SYMS: CORE_SYMBOLS.slice(), liveQuoteData: {},
  trades: [], livePrices: {}, watchCaps: {},
  saveWatch() {}, refreshMarket() {}, showToast() {},
  ensureCap() {},
};

export function configureWatchUI(host) {
  if (host) S = host;
}

/** 观察列表的排序方式（只影响这一个列表，留在视图层）。 */
let watchSort = 'default';

/** 公司总市值 → 显示用短文案（$5.48T / $449B / —）；拿不到就显示「—」，绝不猜。 */
export function capText(value,sym){if(value===undefined)return '…';var n=Number(value);if(!Number.isFinite(n)||n<=0)return '—';/* v443：市值随价格实时变化 —— 用抓取时的基准价把缓存值按当前价滚动，避免"显示的是几天前的市值"。 */var key=String(sym||'').toUpperCase();var base=Number(S&&S.capBasePrice&&S.capBasePrice[key]);var live=Number((S&&S.livePrices&&S.livePrices[key])||(S&&S.watchQuotes&&S.watchQuotes[key]&&S.watchQuotes[key].price));if(base>0&&live>0)n=n*(live/base);n=displayMoney(n);var cs=currencySymbol();var txt=n>=1e12?cs+(n/1e12).toFixed(2)+'T':n>=1e9?cs+(n/1e9).toFixed(2)+'B':n>=1e6?cs+(n/1e6).toFixed(2)+'M' :cs+Math.round(n).toLocaleString('en-US');var at=Number(S&&S.capsFetchedAt)||0;if(at>0){var d=new Date(at);txt+=' · '+String(d.getMonth()+1).padStart(2,'0')+'/'+String(d.getDate()).padStart(2,'0')}return txt}

function capValueOnly(value,sym){return capText(value,sym).replace(/\s*·\s*\d{2}\/\d{2}$/,'')}
function capDateSuffix(){var at=Number(S&&S.capsFetchedAt)||0;if(!(at>0))return '';var d=new Date(at);return ' ('+String(d.getMonth()+1).padStart(2,'0')+'/'+String(d.getDate()).padStart(2,'0')+')'}

/** 市值格子：先渲染成「…」或已知值，拿到数据后由 updateCapCells 就地替换（详情不重排）。 */
export function capCellHTML(sym){var s=String(sym||'').toUpperCase();return s?'<strong data-cap-sym="'+escapeHtml(s)+'">'+capValueOnly(S.watchCaps&&S.watchCaps[s],s)+'</strong>':'<strong>—</strong>'}

/** 就地刷新所有「总市值」格子（观察行详情 + 敞口行详情可能同时开着）。 */
export function updateCapCells(sym){var s=String(sym||'').toUpperCase();if(!s)return;var els=document.querySelectorAll('[data-cap-sym="'+s+'"]');var val=capValueOnly(S.watchCaps&&S.watchCaps[s],s);var suf=capDateSuffix();for(var i=0;i<els.length;i+=1){els[i].textContent=val;var tile=els[i].closest?els[i].closest('.rd-tile,.rd-mkt'):null;var dEl=tile&&tile.querySelector('[data-cap-date]');if(dEl)dEl.textContent=suf}}

/** 详情里那只标的还没市值时按需补一次（单只几百毫秒），拿到后就地更新。 */
function bindCap(sym){if(!S.ensureCap||!sym)return;S.ensureCap(sym,function(){updateCapCells(sym)})}

/** 行详情里的「总市值」一行（敞口卡与观察列表共用）。 */
/* v443：ETF 的"总市值"其实是基金规模（AUM），标签要写清楚，否则和个股市值混着看必然对不上。 */
export function capLabelFor(sym){var s=String(sym||'').toUpperCase();var etfs=(S&&S.ETF_SYMS)||[];return etfs.indexOf(s)>=0?'基金规模 (AUM)':'总市值'}
function capRowHTML(sym){return '<div class="rd-mkt"><span>'+capLabelFor(sym)+'<em class="rd-cap-date" data-cap-date>'+capDateSuffix()+'</em></span>'+capCellHTML(sym)+'</div>'}

/** 榜单日期 "Sep 26, 2026" → "09/26"。 */
function shortAsOf(text){var m=String(text||'').match(/^([A-Z][a-z]{2})[a-z]* (\d{1,2}),/);if(!m)return String(text||'');var mo=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'].indexOf(m[1])+1;if(mo<1)return String(text||'');return (mo<10?'0':'')+mo+'/'+(Number(m[2])<10?'0':'')+Number(m[2])}

function paintWatchSort(){var sg=document.querySelectorAll('[data-watch-sort]');for(var i=0;i<sg.length;i+=1){sg[i].classList.toggle('is-on',sg[i].getAttribute('data-watch-sort')===watchSort)}}

function renderWatch(){var box=document.getElementById('watchRows');if(!box)return;var rows=toWatchRows(S.watchList,S.watchQuotes);if(watchSort==='chg')rows.sort(function(a,b){return (Number(b.changePct)||-999)-(Number(a.changePct)||-999)});else if(watchSort==='price')rows.sort(function(a,b){return (Number(b.price)||0)-(Number(a.price)||0)});else if(watchSort==='cap')rows.sort(function(a,b){return (Number(S.watchCaps[b.sym])||0)-(Number(S.watchCaps[a.sym])||0)});if(!rows.length){box.innerHTML='<div class="table-empty">还没有观察标的，点「＋ 添加」搜代码或名称</div>';return}box.innerHTML=rows.map(function(r){return '<div class="watch-row"><span class="watch-sym">'+escapeHtml(r.sym)+(r.label!==r.sym?'<small>'+escapeHtml(r.label).replace(/\s*·\s*/g,'<span class="ui-sep" aria-hidden="true"></span>')+'</small>':'')+'</span><span class="watch-price">'+r.priceText+'</span><span class="watch-chg is-'+r.dir+'">'+r.changeText+'</span></div>'}).join('');injectBrandBadges(box, '.watch-row', '.watch-sym');
var cap=document.getElementById('watchStatus');if(cap){var bad=S.watchMissing.length+S.watchInvalid.length;cap.textContent=!S.watchFetchedAt?'—':bad?bad+' 项无数据':'行情正常';cap.className='watch-cap'+(S.watchFetchedAt?(bad?' is-warn':' is-ok'):'')}var meta=document.getElementById('watchMeta');if(meta)meta.innerHTML=S.watchFetchedAt?('行情 '+escapeHtml(syncClockText())+'<span class="ui-sep" aria-hidden="true"></span>共 '+rows.length+' 项<span class="ui-sep" aria-hidden="true"></span>点这里刷新'):'点这里刷新行情<span class="ui-sep" aria-hidden="true"></span>美股非交易时段显示收盘价';}

function renderWatchManage(){var box=document.getElementById('watchManageList');if(!box)return;var wrap=document.getElementById('watchManage');if(wrap&&wrap.hidden)return;box.innerHTML=normalizeWatchlist(S.watchList).map(function(item,i){return '<div class="watch-mrow"><label class="watch-mcheck"><input type="checkbox" data-watch-toggle="'+item.sym+'"'+(item.enabled?' checked':'')+'><span>'+escapeHtml(item.sym)+'</span></label><span class="watch-mtools"><button type="button" class="watch-mbtn" data-watch-move="'+item.sym+'" data-dir="-1" aria-label="上移">↑</button><button type="button" class="watch-mbtn" data-watch-move="'+item.sym+'" data-dir="1" aria-label="下移">↓</button><button type="button" class="watch-mbtn" data-watch-remove="'+item.sym+'" aria-label="移除">×</button></span></div>'}).join('')}

function renderHoldings() {
  S.ETF_SYMS.forEach(function(sym) {
    var box=document.getElementById('hold'+sym);if(!box)return;
    var data=S.holdingsData[sym];
    if(!data||!data.list||!data.list.length){box.innerHTML='<div class="hold-title">'+sym+' 前十大</div><div class="table-empty">暂无数据</div>';return}
    var rows=toHoldingRows(data,S.watchQuotes).slice(0,10);
    box.innerHTML='<div class="hold-title">'+sym+' 前十大<small>'+(data.source==='yahoo'?'实时抓取':'榜单 '+ (data.asOf||'') )+'</small></div>'+rows.map(function(r){return '<div class="hold-row" data-name="'+escapeHtml(r.name)+'"><span class="hold-sym">'+escapeHtml(r.sym)+'<small>'+r.weightText+'</small></span><span class="hold-price">'+r.priceText+'</span><span class="watch-chg is-'+r.dir+'">'+r.changeText+'</span></div>'}).join('');
  });
  var exBox=document.getElementById('holdExpose');
  if(!exBox){var hb=document.getElementById('exposureSlot')||document.querySelector('#holdingsCard .collapsible-body');if(hb){exBox=document.createElement('div');exBox.id='holdExpose';exBox.className='card hold-block';hb.appendChild(exBox)}}
  if(!exBox)return;
  var shx={};S.trades.forEach(function(t){shx[t.symbol]=(shx[t.symbol]||0)+Number(t.shares||0)});
  var valueByEtf={};S.ETF_SYMS.forEach(function(sym){valueByEtf[sym]=Math.max(0,shx[sym]||0)*(S.livePrices[sym]||0)});
  var ex=toExposureRows(S.holdingsData,valueByEtf,15,[]);
  var conc=concentrationSummary({rows:ex.allRows||ex.rows,etfRest:ex.etfRest,base:ex.base,valueByEtf:valueByEtf});
  var m$=function(n){return fmtCompact(n)};
  var maxRowShare=ex.rows.reduce(function(mx,r){return Math.max(mx,Number(r.share)||0)},0)||1;
  var sourceTagsHTML=function(parts){
    if(!Array.isArray(parts)||!parts.length)return '';
    var seen={},tags=[];
    parts.forEach(function(p){
      var m=String(p||'').match(/^(QQQM|VGT|SMH)\b/);
      if(m&&!seen[m[1]]){seen[m[1]]=1;tags.push('<span class="exp-tag" data-etf="'+m[1]+'">'+m[1]+'</span>')}
    });
    return tags.length?'<span class="exp-src-tags">'+tags.join('')+'</span>':'';
  };
  var rh=function(label,note,amount,share,cls,sym,parts,barPct,companyName){
    var direct=String(note||'').indexOf('\u76f4\u63a5\u6301\u6709')>=0||String(note||'').indexOf('1:1')>=0;
    var kind=cls==='exp-rest'?'rest':(direct?'direct':'pierce');
    var pctNum=typeof share==='number'?share:0;
    var widthPct=barPct!=null?barPct:(pctNum>0?Math.max(4,Math.min(100,pctNum)):0);
    var bar=widthPct>0?'<span class="exp-bar"><i style="width:'+widthPct.toFixed(1)+'%"></i></span>':'';
    var etfMatch=cls==='exp-rest'?String(label||'').match(/^(QQQM|VGT|SMH)\b/):null;
    var restEtf=etfMatch?etfMatch[1]:'';
    var restDot=restEtf?'<i class="exp-rest-dot" data-etf="'+restEtf+'"></i>':(cls==='exp-rest'?'<i class="exp-rest-dot"></i>':'');
    var headRow='<span class="hold-sym-head"><strong>'+escapeHtml(label)+'</strong>'+sourceTagsHTML(parts)+'</span>';
    return '<div class="hold-row '+cls+'" data-kind="'+kind+'" data-sym="'+escapeHtml(sym||'')+'" data-name="'+escapeHtml(companyName||'')+'" data-rest-etf="'+escapeHtml(restEtf)+'" data-src="'+escapeHtml(note||'')+'" data-amount="'+Math.round(amount)+'" data-share="'+(typeof share==='number'?share:'')+'">'+(sym?brandBadgeHTML(sym):restDot)+'<span class="hold-sym">'+headRow+bar+'</span><span class="hold-quote"><span class="hold-price">≈ '+m$(amount)+'</span><span class="watch-chg is-flat">'+(typeof share==='number'?share.toFixed(1)+'%':(share||''))+'</span></span></div>'
  };
  var allStockRows=Array.isArray(ex.allRows)&&ex.allRows.length?ex.allRows:ex.rows;
  var mainRows=allStockRows.slice(0,20);
  var overflowRows=allStockRows.slice(20);
  var topRows=mainRows.slice(0,10);
  var tailRows=mainRows.slice(10);
  var renderStock=function(r){
    var relPct=(Number(r.share)||0)>0?Math.max(5,Math.min(100,(Number(r.share)/maxRowShare)*100)):0;
    return rh(r.sym,r.parts.join(' + '),r.amount,r.share,'exp-row',r.sym,r.parts,relPct,r.name||'');
  };
  var stocksHtml='';
  if(mainRows.length){
    stocksHtml='<div class="exp-sec-head"><span>核心穿透个股</span><small>前 20 大<span class="ui-sep" aria-hidden="true"></span>按实际持有排名</small></div>'
      +'<div class="exp-stock-list">'+topRows.map(renderStock).join('')+'</div>';
    if(tailRows.length){
      stocksHtml+='<div class="exp-tail is-collapsed" id="expTailRows">'+tailRows.map(renderStock).join('')+'</div>'
        +'<button type="button" class="exp-tail-toggle" id="btnExpTailToggle" aria-expanded="false">展开其余 '+tailRows.length+' 只个股（第 11–'+mainRows.length+' 名）</button>';
    }
  }
  var restItems='';
  ex.etfRest.forEach(function(r){restItems+=rh(r.label,r.sourceText||('榜单外 '+r.missPct+'%'),r.amount,r.share,'exp-rest','',null,Math.max(4,Math.min(100,Number(r.share)||0)),'')});
  if(overflowRows.length){
    var overAmt=overflowRows.reduce(function(s,r){return s+(Number(r.amount)||0)},0);
    var overShare=ex.base>0?Number((overAmt/ex.base*100).toFixed(1)):0;
    restItems+=rh('其余 '+overflowRows.length+' 只小权重个股','第 21 名以后长尾成分（不含核心前 20）',overAmt,overShare,'exp-rest','',null,Math.max(4,Math.min(100,overShare)),'');
  }
  var restHtml=restItems?'<div class="exp-rest-box"><div class="exp-sec-head"><span>其余分散成分</span><small>不含核心前 20</small></div>'+restItems+'</div>':'';
  var sourceNote=(function(){
    var bySrc={};
    S.ETF_SYMS.forEach(function(k){
      var d=S.holdingsData[k];
      if(d&&d.list&&d.list.length){
        var nm=d.source==='stockanalysis'?(d.stale?'stockanalysis 缓存':'stockanalysis'):d.source==='yahoo'?'Yahoo':'官方快照';
        var dt=d.asOf?shortAsOf(d.asOf):'';
        if(!bySrc[nm])bySrc[nm]=[];
        if(dt&&bySrc[nm].indexOf(dt)<0)bySrc[nm].push(dt);
      }
    });
    var parts=Object.keys(bySrc).map(function(nm){
      var dates=bySrc[nm].sort();
      if(!dates.length)return nm;
      return escapeHtml(nm)+' '+(dates.length>1?escapeHtml(dates[0]+'–'+dates[dates.length-1]):escapeHtml(dates[0]));
    });
    return parts.length?'<span class="ui-sep" aria-hidden="true"></span>榜单 '+parts.join(' / '):'';
  })();
  var stocksColHtml=stocksHtml?'<div class="exp-stocks-col">'+stocksHtml+'</div>':'';
  var expGridHtml=(stocksColHtml||restHtml)?('<div class="exp-desktop-grid">'+stocksColHtml+restHtml+'</div>'):'';
  exBox.innerHTML='<div class="hold-title">底层资产敞口<small>按 ETF 持仓穿透</small></div>'+(ex.unavailableEtfs.length?'<div class="ds-empty is-error ds-empty-compact" role="status"><span class="ds-empty-title">成分股数据不完整</span><span class="ds-empty-hint">'+escapeHtml(ex.unavailableEtfs.join(' / '))+' 暂未取到榜单；相关市值暂按“其余成分”保留，集中度仅供参考。</span></div>':'')+concentrationHtml(conc)+expGridHtml+'<div class="watch-meta expo-note">分母 = 持仓市值合计 '+m$(ex.base)+'（不含现金）'+sourceNote+'</div>';
  var tbtn=document.getElementById('btnExpTailToggle');
  if(tbtn){
    tbtn.addEventListener('click',function(){
      var tail=document.getElementById('expTailRows');if(!tail)return;
      var collapsed=tail.classList.toggle('is-collapsed');
      tbtn.setAttribute('aria-expanded',collapsed?'false':'true');
      tbtn.textContent=collapsed?('展开其余 '+tailRows.length+' 只个股（第 11–'+mainRows.length+' 名）'):'收起第 11–'+mainRows.length+' 名';
    });
  }
}

/* 首次抓行情：开屏要遮 1.5 秒，这段时间正好用来拉数据——
   以前是开机后 1.2 秒才发第一枪，等于白等 1 秒（开屏结束时观察列表还没数据）。 */
function initWatchUI(){var more=document.getElementById('btnWatchMore'),menu=document.getElementById('watchMenu');function closeMenu(){if(!menu)return;menu.hidden=true;if(more){more.setAttribute('aria-expanded','false');more.classList.remove('is-open')}}if(more&&menu)more.addEventListener('click',function(e){e.stopPropagation();var open=menu.hidden;menu.hidden=!open;more.setAttribute('aria-expanded',String(open));more.classList.toggle('is-open',open);if(open){var sp=document.getElementById('watchSearchPanel');if(sp){sp.hidden=true;var ab2=document.getElementById('btnWatchAddOpen');if(ab2)ab2.setAttribute('aria-expanded','false')}}});document.body.addEventListener('click',function(e){if(!menu||menu.hidden)return;var t=e.target;if((menu.contains&&menu.contains(t))||(more&&more.contains&&more.contains(t)))return;closeMenu()});var segs=document.querySelectorAll('[data-watch-sort]');for(var si=0;si<segs.length;si+=1){(function(sb){sb.addEventListener('click',function(){watchSort=sb.getAttribute('data-watch-sort')||'default';paintWatchSort();renderWatch();closeMenu()})})(segs[si])}var mm=document.getElementById('watchMenuManage');if(mm)mm.addEventListener('click',function(){var box=document.getElementById('watchManage');if(!box)return;box.hidden=false;renderWatchManage();closeMenu();try{box.scrollIntoView({behavior:'smooth',block:'nearest'})}catch(e){logSwallowed("closeMenu",e)}});var mr=document.getElementById('watchMenuRefresh');if(mr)mr.addEventListener('click',function(){S.refreshMarket(true);closeMenu()});var mc=document.getElementById('btnWatchManageClose');if(mc)mc.addEventListener('click',function(){var box=document.getElementById('watchManage');if(box)box.hidden=true});var metaEl=document.getElementById('watchMeta');if(metaEl)metaEl.addEventListener('click',function(){S.refreshMarket(true)});paintWatchSort();document.body.addEventListener('change',function(e){var t=e.target;if(!t||!t.getAttribute)return;var sym=t.getAttribute('data-watch-toggle');if(sym)S.saveWatch(toggleWatch(S.watchList,sym))});document.body.addEventListener('click',function(e){var t=e.target;if(!t||!t.getAttribute)return;var mv=t.getAttribute('data-watch-move');if(mv){S.saveWatch(moveWatch(S.watchList,mv,Number(t.getAttribute('data-dir'))));return}var rm=t.getAttribute('data-watch-remove');if(rm)S.saveWatch(removeWatch(S.watchList,rm))});var header=document.querySelector('#holdingsCard .collapsible-header');if(header)header.addEventListener('click',function(){S.refreshMarket(false)});var obs=new MutationObserver(function(){if(document.body.dataset.activeTab==='console'||document.body.dataset.activeTab==='holding')S.refreshMarket(false)});obs.observe(document.body,{attributes:true,attributeFilter:['data-active-tab']});renderWatch();renderHoldings();/* 管理面板按需渲染：19 个标的 ×3 个按钮(↑↓×) 一直挂在 DOM 里既重又乱，点「管理观察列表」时才生成 */setTimeout(function(){S.refreshMarket(true)},250);setInterval(function(){if(document.visibilityState!=='visible')return;var probe=S.watchQuotes.VGT||S.watchQuotes.SMH;if(!probe||Date.now()-(Number(probe.asOf)||0)>30*60*1000)return;S.refreshMarket(false)},60000);document.body.addEventListener('click',function(e){var row=e.target&&e.target.closest?e.target.closest('.watch-row,.hold-row'):null;if(!row)return;var hiddenTail=row.closest&&row.closest('.exp-tail.is-collapsed');if(hiddenTail){hiddenTail.classList.remove('is-collapsed');var tb=document.getElementById('btnExpTailToggle');if(tb){tb.setAttribute('aria-expanded','true');tb.textContent='收起长尾个股'}}var next=row.nextElementSibling;if(next&&next.classList&&next.classList.contains('row-detail')){next.remove();return}var ek=row.getAttribute('data-kind');if(ek==='rest')return;if(ek){var es=row.querySelector('.hold-sym-head strong')||row.querySelector('.watch-sym,.hold-sym');var el2=String(es&&es.textContent?es.textContent:'').trim();var ea=Number(row.getAttribute('data-amount'))||0,esrRaw=row.getAttribute('data-share'),esr=(esrRaw!==null&&esrRaw!==''&&Number.isFinite(Number(esrRaw)))?Number(esrRaw).toFixed(1):'—',en=row.getAttribute('data-src')||'';var ex2=ek==='direct'?(en||'ETF 1:1 跟踪底层资产'):(en||'重仓榜');var ed=document.createElement('div');ed.className='row-detail is-exposure';var _sym=row.getAttribute('data-sym')||'',_q=(_sym&&S.watchQuotes)?S.watchQuotes[_sym]:null;var _info=_sym?exposureCompanyInfo(_sym,row.getAttribute('data-name')||''):{name:'',sector:''};var companyRow=(_info.name||_info.sector)?'<div class="rd-company">'+(_info.name?'<span class="rd-co-name">'+escapeHtml(_info.name)+'</span>':'<span class="rd-co-name">'+escapeHtml(el2)+'</span>')+(_info.sector?'<span class="rd-co-sector">'+escapeHtml(_info.sector)+'</span>':'')+'</div>':'';var hasPrice=!!(_q&&_q.price);var chgPct=hasPrice?(Number(_q.changePct)||0):0;var priceTile=hasPrice?('<div class="rd-tile"><span class="rd-tile-label">现价</span><div class="rd-tile-val-row"><strong>$'+Number(_q.price).toFixed(2)+'</strong><span class="rd-chg-pill '+(chgPct>=0?'is-up':'is-down')+'">'+(chgPct>=0?'+':'')+chgPct.toFixed(2)+'%</span></div></div>'):'';var capTile=_sym?('<div class="rd-tile'+(hasPrice?'':' is-wide')+'"><span class="rd-tile-label">'+capLabelFor(_sym)+'<em class="rd-cap-date" data-cap-date>'+capDateSuffix()+'</em></span>'+capCellHTML(_sym)+'</div>'):'';ed.innerHTML=companyRow+'<div class="rd-bento"><div class="rd-tile"><span class="rd-tile-label">估算市值</span><strong>≈ $'+Math.round(ea).toLocaleString('en-US')+'</strong></div><div class="rd-tile"><span class="rd-tile-label">持仓占比</span><strong>'+escapeHtml(String(esr))+'%</strong></div>'+priceTile+capTile+'</div><div class="rd-source-row"><span>穿透来源</span><b>'+escapeHtml(ex2)+'</b></div>';row.after(ed);bindCap(_sym);return}var symEl=row.querySelector('.watch-sym,.hold-sym');if(!symEl)return;var sym=String(symEl.childNodes[0]?symEl.childNodes[0].textContent:'').trim();if(!sym)return;var q=S.watchQuotes[sym];if(!q){S.showToast(sym+'：'+(S.watchInvalid.indexOf(sym)>=0?'该代码暂无行情源':S.watchMissing.indexOf(sym)>=0?'抓取失败，点「↻ 刷新」重试':'暂无数据'),'err');return}var pEl=row.querySelector('.watch-price,.hold-price'),cEl=row.querySelector('.watch-chg'),wEl=row.querySelector('.hold-sym small'),nEl=row.getAttribute('data-name');var when=q.asOf?new Date(q.asOf).toLocaleString('zh-CN',{month:'long',day:'numeric',hour:'2-digit',minute:'2-digit'}):'—';var fixed=function(v){var n=Number(v);return Number.isFinite(n)&&n>0?(q.currency==='KRW'||q.currency==='JPY'?'₩':'$')+n.toLocaleString('en-US',{minimumFractionDigits:0,maximumFractionDigits:2}):'—'};var sh={};S.trades.forEach(function(t){sh[t.symbol]=(sh[t.symbol]||0)+Number(t.shares||0)});var box=row.closest('#holdVGT')?'VGT':(row.closest('#holdSMH')?'SMH':null);var etfVal=box?(sh[box]||0)*(S.livePrices[box]||0):0,w=wEl?parseFloat(wEl.textContent)||0:0;var fixed=function(v){var n=Number(v);return Number.isFinite(n)&&n>0?(q.currency==='KRW'||q.currency==='JPY'?'₩':'$')+n.toLocaleString('en-US',{minimumFractionDigits:0,maximumFractionDigits:2}):'—'};var money=function(n){return '$'+Math.round(n).toLocaleString('en-US')};var d=document.createElement('div');d.className='row-detail';var html='';html+=(nEl?'<div class="rd-sub">'+escapeHtml(nEl)+'</div>':'');if(etfVal>0&&w>0){html+='<div class="rd-exp"><div class="rd-exp-row"><span>穿透敞口</span><strong>≈ '+money(etfVal*w/100)+'</strong></div><div class="rd-exp-note">'+box+' '+money(etfVal)+' × '+w.toFixed(2)+'%</div><div class="rd-bar"><i style="width:'+Math.min(100,w)+'%"></i></div></div>'}html+=capRowHTML(sym);html+='<div class="rd-meta">昨收 '+fixed(q.prevClose)+'<span class="ui-sep" aria-hidden="true"></span>行情 '+when+'<span class="ui-sep" aria-hidden="true"></span>'+(q.source==='coingecko'?'CoinGecko':'Yahoo')+'<br>币种 '+(q.currency||'USD')+(w>0?'<span class="ui-sep" aria-hidden="true"></span>权重 '+w.toFixed(2)+'%':'')+'</div>';d.innerHTML=html;row.after(d);bindCap(sym)})}

/* ===== v251：侧栏行情行与价格时间戳（从 index.js 搬来） ===== */

/** 北京时间文案（策略页/侧栏的行情时间都用它）。 */
function formatChinaTime(d){d=d||new Date();try{return new Intl.DateTimeFormat('zh-CN',{timeZone:HOME_TIME_ZONE,month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(d)}catch(e){return d.toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})}}

/** 侧边栏「市场行情」那一块：每支标的的价格行 + 迷你走势 + 更新时间。 */
function updateSidebarPrices(){
  var c={};
  try{c=JSON.parse(readRaw(KEYS.prices)||'{}')}catch(e){logSwallowed("updateSidebarPrices",e)}
  var migrated=false;
  for(var k in c){if(c[k]&&c[k].ts&&!c[k].time){c[k].time=c[k].ts;migrated=true}}
  if(migrated)try{LS.setItem(KEYS.prices,JSON.stringify(c))}catch(e){logSwallowed("updateSidebarPrices",e)}
  var h='',hasAnyHistory=false;
  S.ETF_SYMS.forEach(function(s){
    var d=S.liveQuoteData[s]||c[s],name=ETF_NAMES[s]||s;
    if(d&&d.price){
      var ch2=Number(d.change)||0,prev=d.price-ch2,pct=prev>0?ch2/prev*100:0;
      var isFlat=Math.abs(ch2)<.0001,chClr=isFlat?'var(--muted)':ch2>0?'var(--ok)':'var(--red)';
      var chSign=ch2>0?'+':'',sparkPath=sparklinePath(d.history),hasHistory=!!sparkPath;
      var title=hasHistory?'近一月真实日线收盘走势':'暂无历史走势';
      hasAnyHistory=hasAnyHistory||hasHistory;
      h+='<div class="sb-price-row" data-sym="'+s+'"><span class="spr-id"><strong>'+brandBadgeHTML(s)+s+'</strong><small>'+name+'</small></span>'+
        (hasHistory?'<svg class="spr-spark" viewBox="0 0 58 22" role="img" aria-label="'+title+'" style="color:'+chClr+'"><path d="'+sparkPath+'"/></svg>':'')+
        '<span class="spr-quote"><b class="spr-price">'+fmtQuote(d.price)+'</b><small class="spr-chg" style="color:'+chClr+'">'+chSign+pct.toFixed(2)+'%</small></span></div>';
    }else{
      h+='<div class="sb-price-row" data-sym="'+s+'"><span class="spr-id"><strong>'+brandBadgeHTML(s)+s+'</strong><small>'+name+'</small></span><span class="spr-quote"><b class="spr-price">--</b><small class="spr-chg">等待报价</small></span></div>';
    }
  });
  var live=document.getElementById('sbLivePrices');
  if(live)live.innerHTML=h||'暂无';
  var quoteValues=Object.values(Object.assign({},c,S.liveQuoteData));
  var t=quoteValues.map(function(d){return d&&(d.time||d.ts)}).filter(Boolean).sort().pop(),age='',ts='',m=Infinity;
  if(t){
    m=Math.max(0,Math.round((Date.now()-t)/60000));
    var relative=m<1?'刚刚':m<60?m+'分钟前':m<1440?Math.floor(m/60)+'小时前':Math.floor(m/1440)+'天前';
    age=m>5?'延迟 '+relative:relative;
    ts=formatChinaTime(new Date(t));
  }
  var marketTime=document.getElementById('sbMarketTime');
  if(marketTime)marketTime.textContent=!t?'等待':m>5?'延迟':'已更新';
  var meta=document.getElementById('sbPriceMeta');
  if(meta)meta.innerHTML=t?('北京时间 '+escapeHtml(ts)+'（'+escapeHtml(age)+'）<span class="ui-sep" aria-hidden="true"></span>'+(hasAnyHistory?'近一月日线':'历史曲线待更新')):'曲线等待历史数据';
  var pt=document.getElementById('hmPriceTime');
  if(pt){
    var srcSet=[];
    S.ETF_SYMS.forEach(function(sym){
      var raw=(S.liveQuoteData[sym]&&S.liveQuoteData[sym].source)||(c[sym]&&c[sym].source)||'';
      var lbl=raw==='yahoo'?'Yahoo':raw==='finnhub'?'Finnhub':raw==='tencent'?'腾讯':raw==='manual'||raw==='手动'?'手动':raw;
      if(lbl&&lbl!=='缓存'&&srcSet.indexOf(lbl)<0)srcSet.push(lbl);
    });
    var srcTail=srcSet.length?('<span class="ui-sep" aria-hidden="true"></span>'+escapeHtml(srcSet.join(' / '))):'';
    pt.innerHTML=t?('北京时间 '+escapeHtml(ts)+'（'+escapeHtml(age)+'）'+srcTail):'';
  }
}

/** 渲染后注入品牌徽标（插在整行开头，与整行垂直居中）。
    代码优先读行上的 data-sym（观察列表的行都带），再退回子元素里的文本节点 / 第一个元素子节点。
    有品牌标识就用它，没有就回落"资产色底 + 首字母"，保证任何标的都有标可显示。 */
function injectBrandBadges(root, rowSel, symSel) {
  if (!root || !root.querySelectorAll) return;
  Array.prototype.forEach.call(root.querySelectorAll(rowSel), function (row) {
    if (row.querySelector('.sym-badge')) return;              // 已注入过就跳过
    var sym = String(row.getAttribute('data-sym') || '').trim();
    var symEl = symSel ? row.querySelector(symSel) : null;
    if (!sym && symEl) {
      for (var i = 0; i < symEl.childNodes.length; i += 1) {
        var n = symEl.childNodes[i];
        if (n.nodeType === 3 && String(n.textContent).trim()) { sym = String(n.textContent).trim(); break; }
      }
      if (!sym && symEl.firstElementChild) sym = String(symEl.firstElementChild.textContent).trim();
    }
    if (!sym) return;
    row.insertAdjacentHTML('afterbegin', brandBadgeHTML(sym));
  });
}
export { paintWatchSort, renderWatch, renderWatchManage, renderHoldings, initWatchUI, updateSidebarPrices };
