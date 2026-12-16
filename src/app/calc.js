// 持仓与盈亏计算：纯函数，不依赖 DOM，可直接单测。
// 由 scripts/_split-calc.mjs 从 index.js 搬出，计算逻辑一字未改。

export function computeHoldings(list){
var holdings={},totalBuys=0,totalInvested=0,totalRealized=0;



  var sorted=[].concat(list).sort(function(a,b){return a.date.localeCompare(b.date)});



  for(var i=0;i<sorted.length;i++){



    var t=sorted[i],sym=t.symbol,sh=Number(t.shares),pr=Number(t.price);



    if(!holdings[sym])holdings[sym]={shares:0,cost:0,realized:0};



    if(sh>0){holdings[sym].shares+=sh;holdings[sym].cost+=sh*pr;totalBuys+=sh*pr;totalInvested+=sh*pr}



    else{var preAvg=holdings[sym].shares>0?holdings[sym].cost/holdings[sym].shares:pr;var soldCost=Math.abs(sh)*preAvg;var soldProceeds=Math.abs(sh)*pr;holdings[sym].shares+=sh;holdings[sym].cost-=soldCost;holdings[sym].realized+=soldProceeds-soldCost;totalRealized+=soldProceeds-soldCost}



  }
  return {holdings:holdings,totalBuys:totalBuys,totalInvested:totalInvested,totalRealized:totalRealized};
}

export function buildPositionRows(holdings,prices){
var totalCost=0,totalValue=0,hasPriced=false,unpriced=[];



  var rows=[];



  for(var sym in holdings){var h=holdings[sym];if(h.shares<=0)continue;var avgCost=h.shares>0?h.cost/h.shares:0,priced=prices[sym]&&prices[sym]>0;var curPrice=priced?prices[sym]:null,value=priced?h.shares*curPrice:null;var unrealPnL=priced?value-h.cost:null,pnlPct=(priced&&h.cost>0)?unrealPnL/h.cost:null;totalCost+=h.cost;if(priced){totalValue+=value;hasPriced=true}else unpriced.push(sym);rows.push({sym:sym,shares:h.shares,avgCost:avgCost,priced:priced,curPrice:curPrice,value:value,unrealPnL:unrealPnL,pnlPct:pnlPct,realized:h.realized||0})}
  return {rows:rows,totalCost:totalCost,totalValue:totalValue,hasPriced:hasPriced,unpriced:unpriced};
}

/**
 * 现金修正的执行计划（纯函数，可直接单测）。
 *
 * 背景（v318）：现金修正以前只挡 `v === 0`，填负数就直接记账 —— 而"负现金"会让总资产一起变负，
 * 且没有任何提示。负数修正是"往回改"的非常规操作，必须二次确认；如果修完会变成负数，
 * 还要在确认框里明确警告一次。正数修正（补记一笔）保持原来的直接执行，不打扰用户。
 *
 * 返回：{ delta, next, needsConfirm, willGoNegative }；文案由调用方拼（金额格式化属于视图层）。
 */
export function cashCorrectionPlan(currentCash, delta) {
  var cur = Number(currentCash) || 0;
  var d = Number(delta) || 0;
  var next = cur + d;
  return { delta: d, next: next, needsConfirm: d < 0, willGoNegative: next < 0 };
}

/**
 * 编辑单笔交易（纯函数，含现金与持股一致性校验）：
 * 不直接改 cashBalance，因为可用现金 = cashBalance + Σ卖出 − Σ买入。
 */
export function applyTradeEdit(trades, id, patch, cashBalance) {
  var list = Array.isArray(trades) ? trades.slice() : [];
  var idx = -1;
  for (var i = 0; i < list.length; i += 1) {
    if (String(list[i] && list[i].id) === String(id)) { idx = i; break; }
  }
  if (idx < 0) return { ok: false, error: '找不到该笔交易记录' };
  var old = list[idx];
  var p = patch || {};
  var sym = String(p.symbol || old.symbol || '').toUpperCase().trim();
  var date = String(p.date || old.date || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, error: '请输入有效日期' };
  var type = p.type === 'sell' ? 'sell' : 'buy';
  var sharesAbs = Math.abs(Number(p.shares));
  var price = Number(p.price);
  if (!(sharesAbs > 0) || !isFinite(sharesAbs)) return { ok: false, error: '请输入有效的股数' };
  if (!(price > 0) || !isFinite(price)) return { ok: false, error: '请输入有效的价格' };
  var next = Object.assign({}, old, {
    symbol: sym,
    date: date,
    type: type,
    shares: type === 'sell' ? -sharesAbs : sharesAbs,
    price: price,
  });
  list[idx] = next;
  // 校验修改后各标的累计持股不为负，且不会令可用现金低于 0（仅当本次修改减少了净现金时拦截）
  var bySym = {};
  var oldNet = Number(cashBalance) || 0;
  var newNet = Number(cashBalance) || 0;
  (trades || []).forEach(function (t) {
    if (!t) return;
    var a = Math.abs(Number(t.shares) || 0) * (Number(t.price) || 0);
    oldNet += Number(t.shares) < 0 ? a : -a;
  });
  list.forEach(function (t) {
    if (!t) return;
    bySym[t.symbol] = (bySym[t.symbol] || 0) + (Number(t.shares) || 0);
    var a = Math.abs(Number(t.shares) || 0) * (Number(t.price) || 0);
    newNet += Number(t.shares) < 0 ? a : -a;
  });
  for (var k in bySym) {
    if (bySym[k] < -0.000001) {
      return { ok: false, error: '修改后 ' + k + ' 持仓股数会变为负数（当前 ' + bySym[k].toFixed(2) + ' 股）' };
    }
  }
  if (newNet < -0.01 && newNet < oldNet - 0.01) {
    return { ok: false, error: '修改后可用现金不足（差额 ' + Math.abs(newNet).toFixed(2) + ' 美元）' };
  }
  list.sort(function (a, b) { return String(a.date || '').localeCompare(String(b.date || '')); });
  return { ok: true, trades: list, prev: old, next: next, netCashAfter: newNet };
}

/**
 * 编辑单笔资金流水（纯函数，精准计算 cashBalance 差额）：
 * 保持与 cashSigned 口径完全一致：出金/权利金退回记正数 amount、扣现金；修正- 记负数 amount、扣现金。
 */
export function applyCashLogEdit(cashLog, id, patch, cashBalance, netCash) {
  var list = Array.isArray(cashLog) ? cashLog.slice() : [];
  var idx = -1;
  for (var i = 0; i < list.length; i += 1) {
    if (String(list[i] && list[i].id) === String(id)) { idx = i; break; }
  }
  if (idx < 0) return { ok: false, error: '找不到该笔资金流水' };
  var old = list[idx];
  var p = patch || {};
  var date = String(p.date || old.date || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, error: '请输入有效日期' };
  var type = String(p.type || old.type || '').trim();
  if (!type) return { ok: false, error: '请选择资金类型' };
  var rawAmt = Number(p.amount);
  if (!isFinite(rawAmt) || rawAmt === 0) return { ok: false, error: '请输入有效金额' };
  var storedAmt = type === '修正-' ? -Math.abs(rawAmt) : Math.abs(rawAmt);
  var next = Object.assign({}, old, { date: date, type: type, amount: storedAmt });
  var signedOf = function (l) {
    var t = String(l && l.type || ''), a = Number(l && l.amount) || 0;
    return (t === '出金' || t.indexOf('权利金退回') >= 0) ? -a : a;
  };
  var delta = signedOf(next) - signedOf(old);
  var nextNet = (Number(netCash) || 0) + delta;
  if (type === '出金' && delta < -0.01 && nextNet < -0.01) {
    return { ok: false, error: '修改后可用现金不足（将低于 $0）' };
  }
  list[idx] = next;
  list.sort(function (a, b) { return String(a.date || '').localeCompare(String(b.date || '')); });
  return {
    ok: true,
    cashLog: list,
    prev: old,
    next: next,
    delta: delta,
    cashBalance: (Number(cashBalance) || 0) + delta,
    netCashAfter: nextNet,
  };
}
