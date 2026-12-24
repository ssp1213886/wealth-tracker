// 首页/侧栏的持仓视图层：指标卡、盈亏明细、持仓表、目标进度、回撤面板、行情胶囊。
// v250 从 index.js 的 updatePortfolio 里抽出（行为完全一致）：
//   这里只负责"把算好的数字写进 DOM"，计算仍全部在 index.js（computeHoldings / portfolioTotals / dailyChange / goalProgress）。

import { fmtFull, fmtQuote, fmtPnLFull } from './util.js';
import { escapeHtml, emptyStateHTML } from './render.js';
import { cashPctOf } from './portfolio.js';

/** 大额金额缩写（$1.23M / $456K）——index.js 的 fmt$，其余地方也在用，这里用注入。 */
let deps = {
  getAssetColor: () => '',
  pricePill: () => '',
  fmtMoney: (n) => String(n),
};

export function configurePortfolioView(next) {
  const d = next || {};
  if (typeof d.getAssetColor === 'function') deps.getAssetColor = d.getAssetColor;
  if (typeof d.pricePill === 'function') deps.pricePill = d.pricePill;
  if (typeof d.fmtMoney === 'function') deps.fmtMoney = d.fmtMoney;
}

/** 盈亏百分比括号写法：+12.3% / -4.5%（纯函数，v250 从 index.js 搬来） */
export function fmtPnLPctParen(n){if(!isFinite(n)||isNaN(n))return'';return'('+(n>=0?'+':'')+(n*100).toFixed(1)+'%)'}

/** 顶部三张指标卡：总市值 / 总资产 / 现金占比。 */
export function renderMetricsTop(doc, m) {
  // 行情还没到：给依赖现价的数字加骨架微光（CSS 里的 .is-skeleton），避免满屏 "-"
  ['hmValue', 'hmUnreal', 'hmPnL'].forEach(function (id) {
    const el = doc.getElementById(id);
    if (el && el.classList && el.classList.toggle) el.classList.toggle('is-skeleton', !m.hasPriced);
  });
  doc.getElementById('hmValue').textContent=m.hasPriced?fmtFull(m.totalValue):'-';var totalAssetValue=m.totals.totalAssets,ht=doc.getElementById('hmTotal');if(ht)ht.textContent=fmtFull(totalAssetValue);var hcp=doc.getElementById('hmCashPct');if(hcp)hcp.textContent=cashPctText(m.totals.cashPct);var holdPctNum=m.totals.cashPct==null?null:Math.max(0,100-m.totals.cashPct);var hhp=doc.getElementById('hmHoldPct');if(hhp)hhp.textContent=holdPctNum==null?'—':(holdPctNum.toFixed(1)+'%');var mcp=doc.getElementById('msCashPct');if(mcp)mcp.textContent=m.totals.cashPct==null?'':('占 '+m.totals.cashPct.toFixed(1)+'%');var mhp=doc.getElementById('msHoldPct');if(mhp)mhp.textContent=holdPctNum==null?'':('占 '+holdPctNum.toFixed(1)+'%');var hhb=doc.getElementById('heroHoldBar'),hcb=doc.getElementById('heroCashBar'),hhpl=doc.getElementById('heroHoldPct'),hcpl=doc.getElementById('heroCashPct');if(hhb&&hcb&&holdPctNum!=null){hhb.style.flex=Math.max(0.5,holdPctNum).toFixed(1);hcb.style.flex=Math.max(0.5,m.totals.cashPct).toFixed(1)}if(hhpl)hhpl.textContent=holdPctNum==null?'—':(holdPctNum.toFixed(1)+'%');if(hcpl)hcpl.textContent=m.totals.cashPct==null?'—':(m.totals.cashPct.toFixed(1)+'%');
}

/**
 * 现金占比的显示文案：null（总资产 ≤ 0，占比无意义）→「—」。
 * 与 `portfolio.js` 的 `cashPctOf` 配对：口径一份、文案一份，两处调用点共用（见 cashPctOf 的注释）。
 */
export function cashPctText(cashPct) {
  return cashPct == null ? '—' : cashPct.toFixed(1) + '%';
}

/**
 * 只刷新桌面指标卡里"依赖现金"的两格：总资产 + 现金占比（v320 从 index.js 的 updateMobStatusBar 挪来）。
 *
 * 为什么要单独一个入口：现金修正 / 入金出金 / 收权利金这些路径只动了现金，不需要重算整个组合，
 * 但桌面卡必须跟着变。桌面卡属于本模块，DOM 写入就留在本模块 ——
 * 手机状态栏函数（updateMobStatusBar）不该再顺手指挥桌面卡片（v319 的重复公式就是这么来的）。
 */
export function renderCashTotals(doc, totalAssets, netCash) {
  const t = doc.getElementById('hmTotal');
  if (t) t.textContent = fmtFull(totalAssets);
  const pct = cashPctOf(totalAssets, netCash);
  const holdPct = pct == null ? null : Math.max(0, 100 - pct);
  const p = doc.getElementById('hmCashPct');
  if (p) p.textContent = cashPctText(pct);
  const hp = doc.getElementById('hmHoldPct');
  if (hp) hp.textContent = holdPct == null ? '—' : (holdPct.toFixed(1) + '%');
  const mp = doc.getElementById('msCashPct');
  if (mp) mp.textContent = pct == null ? '' : ('占 ' + pct.toFixed(1) + '%');
  const mhp = doc.getElementById('msHoldPct');
  if (mhp) mhp.textContent = holdPct == null ? '' : ('占 ' + holdPct.toFixed(1) + '%');
  const hhb = doc.getElementById('heroHoldBar'), hcb = doc.getElementById('heroCashBar');
  if (hhb && hcb && holdPct != null) { hhb.style.flex = Math.max(0.5, holdPct).toFixed(1); hcb.style.flex = Math.max(0.5, pct).toFixed(1); }
  const hhpl = doc.getElementById('heroHoldPct'), hcpl = doc.getElementById('heroCashPct');
  if (hhpl) hhpl.textContent = holdPct == null ? '—' : (holdPct.toFixed(1) + '%');
  if (hcpl) hcpl.textContent = pct == null ? '—' : (pct.toFixed(1) + '%');
}

/** 今日涨跌、总盈亏、以及"浮动/已实现/股息"明细徽章（v442：期权已下线，不再显示权利金）。 */
export function renderMetricsPnl(doc, m) {
var hu=doc.getElementById('hmUnreal');if(hu){hu.textContent=m.hasPriced?fmtPnLFull(m.dailyChg):'-';hu.className='m-val '+(m.hasPriced?(m.dailyChg>=0?'pnl-pos':'pnl-neg'):'')}
  var hup=doc.getElementById('hmUnrealPct');if(hup){if(m.hasPriced&&m.dailyPct!=null){var s2=m.dailyPct>=0?'+':'';hup.innerHTML='<span style=color:'+(m.dailyPct>=0?'var(--ok)':'var(--red)')+';font-weight:600>'+s2+m.dailyPct.toFixed(2)+'% 今日</span>'}else{hup.textContent='按实时价估算'}}
  var hp=doc.getElementById('hmPnL');if(hp){hp.textContent=m.hasPriced&&m.totalPnL!=null?fmtPnLFull(m.totalPnL):'-';hp.className='m-val '+(m.hasPriced&&m.totalPnL!=null?(m.totalPnL>=0?'pnl-pos':'pnl-neg'):'')}
  /* v394：百分比从"小字行"提到金额旁边（胶囊）—— 它回答的是"投进去的钱赚了多少"，
     比一堆明细小字更该先被看到；小字行只留浮动/已实现/股息。
     胶囊的文案带 title/aria：分母是**累计入金**（与年度复盘的 CAGR 同源），别和"今日 %"混。 */
  var hppill=doc.getElementById('hmPnLPctPill');
  if(hppill){
    var showPct=!!(m.hasPriced&&m.totalPct!=null);
    hppill.hidden=!showPct;
    if(showPct){
      var ptxt=(m.totalPct>=0?'+':'')+(m.totalPct*100).toFixed(1)+'%';
      hppill.textContent=ptxt;
      hppill.className='m-pct '+(m.totalPct>=0?'is-pos':'is-neg');
      hppill.title='累计收益 ÷ 累计净入金 = '+ptxt;
      hppill.setAttribute('aria-label','累计收益率 '+ptxt+'（对累计净入金）');
    }else{hppill.textContent='';hppill.className='m-pct';hppill.title='';hppill.setAttribute('aria-label','');}
  }
  // 收益页的「累计收益」卡（与分析页同一份口径，不另算一套）
  var anTotal = doc.getElementById('anTotalPnl');
  if (anTotal) {
    var hasPnl = !!(m.hasPriced && m.totalPnL != null);
    anTotal.textContent = hasPnl ? fmtPnLFull(m.totalPnL) : '—';
    anTotal.className = hasPnl ? (m.totalPnL >= 0 ? 'pos' : 'neg') : '';
  }
  var anPct = doc.getElementById('anTotalPct');
  if (anPct) {
    var hasPct = !!(m.hasPriced && m.totalPct != null);
    anPct.textContent = hasPct ? ((m.totalPct >= 0 ? '+' : '') + (m.totalPct * 100).toFixed(1) + '%') : '—';
    anPct.className = 'an-pnl-pct' + (hasPct ? (m.totalPct >= 0 ? ' pos' : ' neg') : '');
  }
  var anU = doc.getElementById('anPnlUnreal');
  if (anU) {
    var uVal = m.totalPnLUnreal || 0;
    anU.textContent = fmtPnLFull(uVal);
    anU.className = uVal > 0 ? 'pos' : (uVal < 0 ? 'neg' : '');
  }
  var anR = doc.getElementById('anPnlRealized');
  if (anR) {
    var rVal = m.totalRealized || 0;
    anR.textContent = fmtPnLFull(rVal);
    anR.className = rVal > 0 ? 'pos' : (rVal < 0 ? 'neg' : '');
  }
  var anD = doc.getElementById('anPnlDividend');
  if (anD) {
    var dVal = (Number(m.dividendTotal) || 0) + (Number(m.cashAdjustment) || 0);
    anD.textContent = fmtPnLFull(dVal);
    anD.className = dVal > 0 ? 'pos' : (dVal < 0 ? 'neg' : '');
    var dLbl = anD.previousElementSibling;
    if (dLbl && dLbl.tagName === 'SPAN') dLbl.textContent = (Number(m.cashAdjustment) || 0) !== 0 ? '股息/调整' : '股息';
  }
  var hpp=doc.getElementById('hmPnLPct');if(hpp){var s='';if(!(m.hasPriced&&m.totalPct!=null)&&m.unpriced.length>0){s+='需设价:'+m.unpriced.join(',')+'<br>'}var uc=m.totalPnLUnreal||0,rc=m.totalRealized;s+='<span class="hm-pnl-chip '+(uc>=0?'is-pos':'is-neg')+'">浮动 '+fmtPnLFull(uc)+'</span>';s+='<span class="hm-pnl-chip '+(rc>=0?'is-pos':'is-neg')+'">已实现 '+fmtPnLFull(rc)+'</span>';var dv=Number(m.dividendTotal)||0;if(dv!==0){s+='<span class="hm-pnl-chip '+(dv>=0?'is-pos':'is-neg')+'">股息 '+fmtPnLFull(dv)+'</span>'}var adj=Number(m.cashAdjustment)||0;if(adj!==0){s+='<span class="hm-pnl-chip '+(adj>=0?'is-pos':'is-neg')+'">调整 '+fmtPnLFull(adj)+'</span>'}hpp.innerHTML=s;}
}

/** 持仓表：每行的资产色、股数、均价、市值、盈亏。 */
/**
 * 手机端持仓列表（div 行）。
 * 为什么单独渲染一份：持仓明细在移动端是一张 <table>，main.css 用 display:block!important +
 * 写死的 grid-column + 伪元素色条把它锁成卡片，纯 CSS 改不动；这里给同一条数据再画一份行式列表，
 * 桌面端仍然用表格（#holdBody 保留，测试与搜索都还认它）。
 */
function renderHoldList(doc, rows) {
  var hl = doc.getElementById('holdList');
  if (!hl) return;
  if (!rows.length) {
    hl.innerHTML = emptyStateHTML({ title: '暂无持仓', hint: '录入第一笔交易后会显示在这里', compact: true, icon: '<svg viewBox="0 0 24 24"><path d="M4 19V6"/><path d="M4 19h16"/><path d="m8 15 3-3 3 3 4-6"/></svg>' });
    return;
  }
  hl.innerHTML = rows.map(function (r) {
    var pnlCls = r.priced && r.unrealPnL != null ? (r.unrealPnL >= 0 ? 'pos' : 'neg') : '';
    var pnlTxt = r.priced && r.unrealPnL != null ? fmtPnLFull(r.unrealPnL) : '—';
    var pctTxt = r.priced && r.pnlPct != null ? ((r.pnlPct >= 0 ? '+' : '') + (r.pnlPct * 100).toFixed(2) + '%') : '';
    var subHtml = escapeHtml(Math.abs(r.shares).toFixed(2) + ' 股') + '<span class="ui-sep" aria-hidden="true"></span>' + escapeHtml('均价 ' + fmtQuote(r.avgCost));
    var valTxt = r.priced ? fmtFull(r.value) : '—';
    return '<div class="hold-li" data-hold-sym="' + escapeHtml(r.sym) + '" style="--row-accent:' + deps.getAssetColor(r.sym) + '">'
      + '<span class="hl-dot" aria-hidden="true"></span>'
      + '<div class="hl-top"><strong class="hl-sym">' + escapeHtml(r.sym) + '</strong><strong class="hl-val">' + valTxt + '</strong></div>'
      + '<div class="hl-bot"><small class="hl-sub">' + subHtml + '</small>'
      + '<small class="hl-pnl ' + pnlCls + '">' + pnlTxt + (pctTxt ? ' (' + pctTxt + ')' : '') + '</small></div>'
      + '</div>';
  }).join('');
}

export function renderHoldingsBody(doc, rows) {
  var hb=doc.getElementById('holdBody');
  renderHoldList(doc, rows);
  if(hb)hb.innerHTML=rows.length?rows.map(function(r){var col=deps.getAssetColor(r.sym);return'<tr data-hold-sym="'+escapeHtml(r.sym)+'" style="--row-accent:'+col+'"><td data-cell="sym"><span class="hold-sym-cell"><i class="td-dot" style="background:'+col+'" aria-hidden="true"></i>'+r.sym+'</span></td><td data-cell="shares">'+Math.abs(r.shares).toFixed(2)+'</td><td data-cell="avg">'+fmtQuote(r.avgCost)+'</td><td data-cell="value">'+(r.priced?fmtFull(r.value):'<span style="color:orange;">-</span>')+'</td><td data-cell="pnl" class="'+(r.priced&&r.unrealPnL!=null?(r.unrealPnL>=0?'pnl-pos':'pnl-neg'):'')+'">'+(r.priced&&r.unrealPnL!=null?fmtPnLFull(r.unrealPnL):'-')+'</td><td data-cell="pct" class="'+(r.priced&&r.pnlPct!=null?(r.pnlPct>=0?'pnl-pos':'pnl-neg'):'')+'">'+(r.priced&&r.pnlPct!=null?((r.pnlPct>=0?'+':'')+(r.pnlPct*100).toFixed(2)+'%'):'-')+'</td><td data-cell="actions"><button type="button" class="hold-detail-btn" title="查看持仓详情" aria-label="查看 '+escapeHtml(r.sym)+' 持仓详情">›</button></td></tr>'}).join(''):'<tr><td colspan="7">'+emptyStateHTML({title:'暂无持仓',hint:'录入第一笔交易后会显示在这里',compact:true,icon:'<svg viewBox="0 0 24 24"><path d="M4 19V6"/><path d="M4 19h16"/><path d="m8 15 3-3 3 3 4-6"/></svg>'})+'</td></tr>';
}

/** 目标进度条 + 差额 + 目标文案 + 轻推算提示。 */
export function renderGoalProgress(doc, g) {
  doc.getElementById('prBar').style.width=g.pctVal+'%';doc.getElementById('prPct').textContent=g.pctVal.toFixed(1)+'%';doc.getElementById('prGap').textContent=fmtFull(g.gap);doc.getElementById('prGap').style.color=g.gap>0?'var(--fg)':'var(--accent)';doc.getElementById('prCostInline').textContent=g.hasPriced?fmtFull(g.totalAssets):fmtFull(g.totalAssets);var tgt=doc.getElementById('targetName');if(tgt)tgt.textContent=deps.fmtMoney(g.target);var tl2=doc.getElementById('targetLabel');if(tl2)tl2.textContent=deps.fmtMoney(g.target);var pti=doc.getElementById('prTargetInline');if(pti)pti.textContent=deps.fmtMoney(g.target);
  var fc=doc.getElementById('roadForecast');
  if(fc){
    var f=g.forecast;
    if(!f){fc.hidden=true;fc.textContent='';}
    else if(f.reached){fc.hidden=false;fc.textContent='已达成当前长期目标';}
    else{
      var annPct=Math.round((f.annualReturn||0.10)*100);
      var lead=f.monthlyDca>0?('按月投 '+deps.fmtMoney(f.monthlyDca)+' + '+annPct+'% 年化推算'):('按 '+annPct+'% 年化复利推算');
      fc.hidden=false;
      fc.textContent=lead+'，预计 '+f.targetYear+' 年达标';
    }
  }
}

/** 距 52 周高点回撤面板（没有行情时显示空态）。 */
export function renderDrawdownPanel(doc, d) {
  var tc=doc.getElementById('hmDrawdown'),ts=doc.getElementById('hmDrawdownSub'),tw=doc.getElementById('hmDrawdownWorst');
  if(d.lines.length>0){tc.className='drawdown-visual';var worst=d.lines.reduce(function(a,b){return a.dd>b.dd?a:b});tc.innerHTML=d.lines.map(function(d){var currentPct=Math.max(2,Math.min(100,100-d.dd)),gapPct=Math.max(0,Math.min(98,d.dd)),barColor=d.dd>=20?'var(--red)':d.dd>=10?'var(--orange)':'var(--muted)',gapMoney='-'+fmtQuote(Math.max(0,d.peak-d.price)).replace(/\.\d+$/,'');return '<div class="drawdown-row" data-sym="'+escapeHtml(d.sym)+'" title="查看 '+escapeHtml(d.sym)+' 趋势图" style="--drawdown-color:'+barColor+'"><span class="drawdown-symbol"><strong>'+escapeHtml(d.sym)+'</strong><small>'+fmtQuote(d.price)+' / '+fmtQuote(d.peak)+'</small></span><div class="drawdown-track" aria-label="'+escapeHtml(d.sym)+' 距离52周高点 '+d.dd.toFixed(1)+'%，还差 '+gapMoney+'"><i class="drawdown-gap" style="width:'+gapPct+'%"></i><i class="drawdown-marker" style="left:'+currentPct+'%"></i></div><span class="drawdown-value">-'+d.dd.toFixed(1)+'%<small>'+gapMoney+'</small></span></div>'}).join('');if(tw)tw.textContent='最大 -'+worst.dd.toFixed(1)+'%';if(ts)ts.style.display='none'}else{tc.className='drawdown-empty';tc.textContent='添加价格后显示';if(tw)tw.textContent='最大 --';if(ts)ts.style.display='none'}
}

/** 首页三支标的的行情胶囊与更新时间。 */
export function renderPricePills(doc, p) {
  doc.getElementById('hmPricesCompact').setAttribute('aria-busy','false');doc.getElementById('hmPricesCompact').innerHTML=p.symbols.map(function(sym){return p.prices[sym]?deps.pricePill(sym,p.prices[sym],p.changes[sym],p.sources[sym]||'',p.changePcts&&p.changePcts[sym]):'<span class="price-pill" data-sym="'+sym+'" style="cursor:pointer"><span class="pp-sym">'+sym+'</span><span style="color:var(--orange)">--</span></span>'}).join('');
  var ct=doc.getElementById('hmPriceTime');if(ct&&!ct.textContent)ct.textContent='更新 '+new Date().toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
}
