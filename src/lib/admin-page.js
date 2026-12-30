// 主账号专属系统诊断页（/admin）：由 Worker 内联返回，零增重主 App 体积。
// 视觉风格严格延续 Apple iOS 26 分组卡片与磨砂玻璃体系，自动同步主站深浅色主题。

export function adminPageHTML(username) {
  const userLabel = String(username || '').replace(/[<>&"']/g, '');
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#f2f2f7">
<meta name="robots" content="noindex">
<title>系统诊断 · My Portfolio</title>
<style>
:root{
  --bg:#f2f2f7;--card:#ffffff;--soft:#f5f5f7;--fg:#1d1d1f;--fg2:#6e6e73;--muted:#86868b;
  --rule:rgba(60,60,67,.12);--accent:#147a4b;--accent-soft:rgba(20,122,75,.10);
  --ok:#16994a;--ok-soft:rgba(22,153,74,.11);
  --warn:#d97706;--warn-soft:rgba(217,119,6,.12);
  --danger:#d93025;--danger-soft:rgba(217,48,37,.11);
  --glass:rgba(255,255,255,.82);--glow:rgba(20,122,75,.09);
  --shadow:0 2px 14px rgba(15,23,42,.04);
}
[data-theme="dark"]{
  --bg:#000000;--card:#1c1c1e;--soft:#2c2c2e;--fg:#f5f5f7;--fg2:#a1a1a6;--muted:#8e8e93;
  --rule:rgba(84,84,88,.48);--accent:#34d380;--accent-soft:rgba(52,211,128,.14);
  --ok:#30d158;--ok-soft:rgba(48,209,88,.15);
  --warn:#ff9f0a;--warn-soft:rgba(255,159,10,.16);
  --danger:#ff453a;--danger-soft:rgba(255,69,58,.16);
  --glass:rgba(28,28,30,.82);--glow:rgba(52,211,128,.10);
  --shadow:0 2px 16px rgba(0,0,0,.35);
}
*{box-sizing:border-box;margin:0;padding:0}
body{
  min-height:100dvh;
  background:radial-gradient(760px 380px at 50% 0%,var(--glow),transparent 68%),var(--bg);
  color:var(--fg);
  font:14px/1.5 -apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI Variable Text","Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei UI",sans-serif;
  -webkit-text-size-adjust:100%;
  padding-bottom:48px;
}
.topbar{
  position:sticky;top:0;z-index:20;
  backdrop-filter:saturate(180%) blur(20px);-webkit-backdrop-filter:saturate(180%) blur(20px);
  background:var(--glass);border-bottom:.5px solid var(--rule);
}
.topbar-inner{
  max-width:1120px;margin:0 auto;padding:12px 20px;
  display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;
}
.brand{display:flex;align-items:center;gap:10px}
.brand img{width:28px;height:28px;border-radius:8px;display:block}
.brand h1{font-size:17px;font-weight:700;letter-spacing:-.02em;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Display","Segoe UI Variable Display","PingFang SC",sans-serif}
.brand .who{font-size:12px;color:var(--muted);padding:2px 8px;border-radius:999px;background:var(--soft)}
.actions{display:flex;align-items:center;gap:8px}
.btn{
  display:inline-flex;align-items:center;justify-content:center;gap:6px;
  min-height:34px;padding:0 14px;border-radius:999px;border:.5px solid var(--rule);
  background:var(--card);color:var(--fg);font:inherit;font-size:13px;font-weight:600;
  cursor:pointer;text-decoration:none;transition:opacity .15s ease,transform .12s ease,background-color .15s ease;
}
.btn:active{transform:scale(.97)}
.btn:disabled{opacity:.5;cursor:default}
.btn-pri{background:var(--accent);color:#fff;border-color:transparent}
[data-theme="dark"] .btn-pri{color:#031a0d}
.btn-ghost{background:var(--soft);border-color:transparent;color:var(--fg2)}
.btn-danger{color:var(--danger);background:var(--danger-soft);border-color:transparent}
.btn-xs{min-height:26px;padding:0 10px;font-size:12px;font-weight:500}
.wrap{max-width:1120px;margin:20px auto 0;padding:0 20px;display:flex;flex-direction:column;gap:16px}
.kpi-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.card{
  background:var(--card);border-radius:20px;border:.5px solid var(--rule);
  box-shadow:var(--shadow);padding:18px 20px;
}
.kpi{padding:16px 18px;display:flex;flex-direction:column;gap:8px}
.kpi-label{font-size:12px;font-weight:500;color:var(--fg2);display:flex;align-items:center;justify-content:space-between}
.kpi-val{font-size:24px;font-weight:700;letter-spacing:-.02em;font-variant-numeric:tabular-nums;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Display","Segoe UI Variable Display","PingFang SC",sans-serif}
.kpi-sub{font-size:12px;color:var(--muted);display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.card-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:14px}
.card-title{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.card-title h2{font-size:16px;font-weight:700;letter-spacing:-.01em}
.pill{
  display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:999px;
  font-size:12px;font-weight:600;background:var(--soft);color:var(--fg2);font-variant-numeric:tabular-nums;
}
.pill.ok{background:var(--ok-soft);color:var(--ok)}
.pill.warn{background:var(--warn-soft);color:var(--warn)}
.pill.err{background:var(--danger-soft);color:var(--danger)}
.dot{width:7px;height:7px;border-radius:50%;display:inline-block;background:var(--muted);flex-shrink:0}
.dot.ok{background:var(--ok)}
.dot.warn{background:var(--warn)}
.dot.err{background:var(--danger)}
.secret-row{display:flex;flex-wrap:wrap;gap:6px}
.probe-groups{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.probe-group{background:var(--soft);border-radius:16px;padding:12px 14px;display:flex;flex-direction:column;gap:2px}
.pg-title{font-size:12px;font-weight:600;color:var(--fg2);padding:0 2px 8px;display:flex;justify-content:space-between}
.probe-row{
  display:flex;align-items:center;justify-content:space-between;gap:10px;
  padding:9px 2px;border-top:.5px solid var(--rule);
}
.probe-row:first-of-type{border-top:0}
.pr-left{min-width:0;display:flex;flex-direction:column;gap:2px}
.pr-name{display:flex;align-items:center;gap:7px;font-size:13px;font-weight:600}
.pr-role{font-size:11px;font-weight:500;color:var(--muted);padding:1px 6px;border-radius:6px;background:var(--card)}
.pr-detail{font-size:12px;color:var(--fg2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:300px}
.pr-right{display:flex;align-items:center;gap:8px;flex-shrink:0;font-variant-numeric:tabular-nums}
.pr-meta{text-align:right;font-size:12px;color:var(--muted);line-height:1.35}
.pr-sample{display:block;font-weight:600;color:var(--fg);font-size:12px}
.holdings-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-bottom:14px}
.hcard{background:var(--soft);border-radius:16px;padding:14px 16px;display:flex;flex-direction:column;gap:8px}
.hcard-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
.hcard-sym{font-size:16px;font-weight:700;letter-spacing:-.01em}
.hcard-meta{font-size:12px;color:var(--fg2);display:flex;flex-direction:column;gap:3px;font-variant-numeric:tabular-nums}
.hcard-top{font-size:12px;color:var(--muted);padding-top:6px;border-top:.5px solid var(--rule)}
.cache-bar{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:10px}
.cache-cats{display:flex;flex-wrap:wrap;gap:6px}
.table-wrap{overflow-x:auto;border-radius:14px;border:.5px solid var(--rule)}
table{width:100%;border-collapse:collapse;font-size:13px;font-variant-numeric:tabular-nums}
th,td{text-align:left;padding:9px 12px;border-bottom:.5px solid var(--rule)}
th{font-size:12px;font-weight:600;color:var(--fg2);background:var(--soft)}
tr:last-child td{border-bottom:0}
.mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px}
.seg{display:inline-flex;padding:3px;border-radius:999px;background:var(--soft);gap:2px}
.seg button{
  border:0;background:transparent;color:var(--fg2);font:inherit;font-size:13px;font-weight:600;
  padding:5px 14px;border-radius:999px;cursor:pointer;
}
.seg button.active{background:var(--card);color:var(--fg);box-shadow:0 1px 4px rgba(15,23,42,.08)}
.log-list{display:flex;flex-direction:column;gap:8px}
.log-item{background:var(--soft);border-radius:14px;padding:12px 14px;display:flex;flex-direction:column;gap:4px}
.log-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.log-msg{font-size:13px;font-weight:600;color:var(--fg);word-break:break-word}
.log-time{font-size:12px;color:var(--muted);font-variant-numeric:tabular-nums}
.log-detail{margin-top:4px;font-size:12px;color:var(--fg2);word-break:break-all;white-space:pre-wrap}
.empty{padding:26px 16px;text-align:center;color:var(--muted);font-size:13px}
.toast{
  position:fixed;left:50%;bottom:24px;transform:translateX(-50%) translateY(16px);opacity:0;pointer-events:none;
  background:var(--fg);color:var(--card);padding:9px 16px;border-radius:999px;font-size:13px;font-weight:600;
  box-shadow:0 8px 24px rgba(0,0,0,.18);transition:opacity .18s ease,transform .18s ease;z-index:40;
}
.toast.show{opacity:1;transform:translateX(-50%) translateY(0)}
@media (max-width:900px){
  .kpi-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
  .probe-groups,.holdings-grid{grid-template-columns:1fr}
}
@media (max-width:520px){
  .topbar-inner,.wrap{padding-left:14px;padding-right:14px}
  .kpi-grid{grid-template-columns:1fr}
}
</style>
</head>
<body>
<header class="topbar">
  <div class="topbar-inner">
    <div class="brand">
      <img src="/icon-192.png" alt="">
      <h1>系统诊断</h1>
      ${userLabel ? `<span class="who">${userLabel}</span>` : ''}
    </div>
    <div class="actions">
      <a class="btn btn-ghost" href="/">← 返回仪表盘</a>
      <button type="button" class="btn" id="btnRefresh">刷新状态</button>
    </div>
  </div>
</header>

<main class="wrap">
  <section class="kpi-grid">
    <div class="card kpi">
      <div class="kpi-label"><span>数据库 D1</span><span class="dot" id="kpiDbDot"></span></div>
      <div class="kpi-val" id="kpiDbVal">检测中…</div>
      <div class="kpi-sub" id="kpiDbSub">正在读取表统计</div>
    </div>
    <div class="card kpi">
      <div class="kpi-label"><span>密钥就绪</span></div>
      <div class="kpi-val" id="kpiSecretVal">—</div>
      <div class="secret-row" id="kpiSecrets"></div>
    </div>
    <div class="card kpi">
      <div class="kpi-label"><span>ETF 成分股同步</span><span class="dot" id="kpiHoldDot"></span></div>
      <div class="kpi-val" id="kpiHoldVal">—</div>
      <div class="kpi-sub" id="kpiHoldSub">QQQM / VGT / SMH</div>
    </div>
    <div class="card kpi">
      <div class="kpi-label"><span>前端报错日志</span><span class="dot" id="kpiLogDot"></span></div>
      <div class="kpi-val" id="kpiLogVal">—</div>
      <div class="kpi-sub" id="kpiLogSub">D1 logs 表最近记录</div>
    </div>
  </section>

  <section class="card">
    <div class="card-head">
      <div class="card-title">
        <h2>上游 API 健康探针</h2>
        <span class="pill" id="probeSummary">未检测</span>
      </div>
      <button type="button" class="btn btn-pri" id="btnProbeAll">立即检测全部</button>
    </div>
    <div class="probe-groups" id="probeGrid"></div>
  </section>

  <section class="card">
    <div class="card-head">
      <div class="card-title">
        <h2>ETF 成分股同步与 D1 缓存</h2>
        <span class="pill" id="cacheTotalPill">0 条</span>
      </div>
      <div class="actions">
        <button type="button" class="btn btn-ghost btn-xs" id="btnClearQuotes">清行情缓存</button>
        <button type="button" class="btn btn-danger btn-xs" id="btnClearAllCache">清空全部缓存</button>
      </div>
    </div>
    <div class="holdings-grid" id="holdingsGrid"></div>
    <div class="cache-bar">
      <div class="cache-cats" id="cacheCats"></div>
    </div>
    <div class="table-wrap" id="cacheTableWrap"></div>
  </section>

  <section class="card">
    <div class="card-head">
      <div class="card-title">
        <div class="seg" role="tablist">
          <button type="button" class="active" data-tab="logs" role="tab" aria-selected="true">前端报错日志</button>
          <button type="button" data-tab="events" role="tab" aria-selected="false">全站最近活动</button>
        </div>
      </div>
      <button type="button" class="btn btn-danger btn-xs" id="btnClearLogs">清空日志</button>
    </div>
    <div id="logsPane"></div>
    <div id="eventsPane" hidden></div>
  </section>
</main>

<div class="toast" id="toast"></div>

<script>
(function(){
  try{
    var saved=localStorage.getItem('wealth_theme');
    var dark=saved==='dark'||(saved!=='light'&&window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches);
    if(dark){document.documentElement.setAttribute('data-theme','dark');var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute('content','#000000')}
  }catch(e){}

  var PROBE_CATALOG=[
    {id:'yahoo-quote',name:'Yahoo Finance',group:'美股行情',role:'主源'},
    {id:'finnhub',name:'Finnhub',group:'美股行情',role:'兜底'},
    {id:'eastmoney',name:'东方财富',group:'美股行情',role:'30日兜底'},
    {id:'coingecko',name:'CoinGecko',group:'加密行情',role:'主源'},
    {id:'binance-us',name:'Binance.US',group:'加密行情',role:'兜底 1'},
    {id:'kraken',name:'Kraken',group:'加密行情',role:'兜底 2'},
    {id:'coinbase',name:'Coinbase',group:'加密行情',role:'兜底 3'},
    {id:'yahoo-fx',name:'Yahoo 汇率',group:'汇率',role:'主源'},
    {id:'er-api',name:'Open ER-API',group:'汇率',role:'兜底'},
    {id:'stockanalysis',name:'StockAnalysis',group:'成分股与市值',role:'Worker 回源'},
    {id:'nasdaq',name:'Nasdaq API',group:'成分股与市值',role:'市值补充'}
  ];
  var probeState={};
  var toastTimer=null;

  function esc(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')}
  function showToast(msg){
    var el=document.getElementById('toast');if(!el)return;
    el.textContent=msg;el.classList.add('show');
    clearTimeout(toastTimer);toastTimer=setTimeout(function(){el.classList.remove('show')},2400);
  }
  function fmtTime(ts){
    if(!ts)return '—';
    try{return new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(ts))}
    catch(e){return new Date(ts).toLocaleString('zh-CN')}
  }
  function fmtAge(ms){
    if(ms==null||ms<0)return '—';
    var m=Math.floor(ms/60000);
    if(m<1)return '刚刚';
    if(m<60)return m+' 分钟前';
    var h=Math.floor(m/60);
    if(h<48)return h+' 小时前';
    return Math.floor(h/24)+' 天前';
  }
  function fmtBytes(n){
    if(!n)return '0 B';
    if(n<1024)return n+' B';
    return (n/1024).toFixed(1)+' KB';
  }

  function renderProbes(){
    var grid=document.getElementById('probeGrid');
    var groups={};
    PROBE_CATALOG.forEach(function(item){
      if(!groups[item.group])groups[item.group]=[];
      groups[item.group].push(item);
    });
    var html='';
    Object.keys(groups).forEach(function(g){
      var rows=groups[g].map(function(item){
        var st=probeState[item.id];
        var dotCls=!st?'':st.status==='ok'?'ok':st.status==='warn'?'warn':st.status==='error'?'err':'';
        var detail=!st?'点击右侧或顶部按钮实测':(st.detail||'—');
        var meta='';
        if(st){
          var httpPart=st.httpStatus?('HTTP '+st.httpStatus):'';
          var latPart=st.latencyMs?(st.latencyMs+'ms'):'';
          var line=[httpPart,latPart].filter(Boolean).join(' · ');
          meta='<div class="pr-meta">'+(st.sample?'<span class="pr-sample">'+esc(st.sample)+'</span>':'')+'<span>'+esc(line||'—')+'</span></div>';
        }
        return '<div class="probe-row">'
          +'<div class="pr-left"><div class="pr-name"><span class="dot '+dotCls+'"></span>'+esc(item.name)+'<span class="pr-role">'+esc(item.role)+'</span></div>'
          +'<div class="pr-detail">'+esc(detail)+'</div></div>'
          +'<div class="pr-right">'+meta+'<button type="button" class="btn btn-ghost btn-xs" data-probe-one="'+esc(item.id)+'">测</button></div>'
          +'</div>';
      }).join('');
      html+='<div class="probe-group"><div class="pg-title"><span>'+esc(g)+'</span><span>'+groups[g].length+' 源</span></div>'+rows+'</div>';
    });
    grid.innerHTML=html;
  }

  function renderStatus(d){
    var dbDot=document.getElementById('kpiDbDot'),dbVal=document.getElementById('kpiDbVal'),dbSub=document.getElementById('kpiDbSub');
    dbDot.className='dot '+(d.db&&d.db.ok?'ok':'err');
    dbVal.textContent=d.db&&d.db.ok?('正常 · '+(d.db.latencyMs!=null?d.db.latencyMs+'ms':'—')):'异常';
    var c=d.counts||{};
    dbSub.textContent=d.db&&d.db.ok?('账号 '+(c.accounts||0)+' · 同步项 '+(c.data||0)+' · 快照 '+(c.snapshots||0)):(d.db&&d.db.error||'连接失败');

    var sec=d.secrets||{};
    var secItems=[
      {label:'AUTH',ok:!!sec.authToken},
      {label:'FINNHUB',ok:!!sec.finnhubApiKey},
      {label:'HOLDINGS',ok:!!sec.holdingsSyncToken}
    ];
    var secReady=secItems.filter(function(x){return x.ok}).length;
    document.getElementById('kpiSecretVal').textContent=secReady+' / '+secItems.length;
    document.getElementById('kpiSecrets').innerHTML=secItems.map(function(x){
      return '<span class="pill '+(x.ok?'ok':'')+'">'+esc(x.label)+' '+(x.ok?'已配':'未配')+'</span>';
    }).join('');

    var hs=d.holdings||[];
    var freshCount=hs.filter(function(x){return x.present&&x.fresh}).length;
    var holdDot=document.getElementById('kpiHoldDot');
    holdDot.className='dot '+(freshCount===hs.length&&hs.length?'ok':freshCount>0?'warn':'err');
    document.getElementById('kpiHoldVal').textContent=freshCount+' / '+hs.length+' 新鲜';
    var newest=hs.reduce(function(mx,x){return Math.max(mx,Number(x.updatedAt)||0)},0);
    document.getElementById('kpiHoldSub').textContent=newest?('最近写入 '+fmtTime(newest)):'尚无 D1 缓存';

    var logCount=Number(c.logs)||0;
    document.getElementById('kpiLogDot').className='dot '+(logCount===0?'ok':'warn');
    document.getElementById('kpiLogVal').textContent=logCount+' 条';
    document.getElementById('kpiLogSub').textContent=logCount===0?'运行平稳，无异常上报':'保留最近 200 条异常';

    document.getElementById('holdingsGrid').innerHTML=hs.map(function(h){
      var pill=h.present?(h.fresh?'<span class="pill ok">新鲜</span>':'<span class="pill warn">已过期</span>'):'<span class="pill err">缺失</span>';
      var topLine=h.top3&&h.top3.length?h.top3.join(' · '):'暂无成分股数据';
      return '<div class="hcard">'
        +'<div class="hcard-head"><span class="hcard-sym">'+esc(h.symbol)+'</span>'+pill+'</div>'
        +'<div class="hcard-meta">'
        +'<span>来源：<strong>'+esc(h.source||'—')+'</strong> · '+esc(h.count||0)+' 只成分股</span>'
        +'<span>榜单日：'+esc(h.asOf||'—')+' · 写入：'+esc(fmtTime(h.updatedAt))+'（'+esc(fmtAge(h.ageMs))+'）</span>'
        +'</div>'
        +'<div class="hcard-top">'+esc(topLine)+'</div>'
        +'</div>';
    }).join('');

    var cs=d.cacheSummary||{};
    document.getElementById('cacheTotalPill').textContent=(c.marketCache||0)+' 条';
    var catMap=[['holdings','成分股'],['quote','行情'],['fx','汇率'],['price','历史日线'],['marketcap','市值'],['other','其他']];
    document.getElementById('cacheCats').innerHTML=catMap.map(function(pair){
      return '<span class="pill">'+pair[1]+' '+(cs[pair[0]]||0)+'</span>';
    }).join('');

    var rc=d.recentCache||[];
    var wrap=document.getElementById('cacheTableWrap');
    if(!rc.length){
      wrap.innerHTML='<div class="empty">D1 market_cache 当前为空</div>';
    }else{
      wrap.innerHTML='<table><thead><tr><th>缓存键</th><th>来源</th><th>写入时间（北京）</th><th>体积</th><th></th></tr></thead><tbody>'
        +rc.map(function(r){
          return '<tr><td class="mono">'+esc(r.key)+'</td><td>'+esc(r.source)+'</td><td>'+esc(fmtTime(r.updatedAt))+'</td><td>'+esc(fmtBytes(r.sizeBytes))+'</td>'
            +'<td style="text-align:right"><button type="button" class="btn btn-ghost btn-xs" data-del-key="'+esc(r.key)+'">清除</button></td></tr>';
        }).join('')+'</tbody></table>';
    }

    var logs=d.errorLogs||[];
    var lp=document.getElementById('logsPane');
    if(!logs.length){
      lp.innerHTML='<div class="empty">暂无前端报错日志</div>';
    }else{
      lp.innerHTML='<div class="log-list">'+logs.map(function(l){
        return '<div class="log-item"><div class="log-head"><span class="log-msg">'+esc(l.message)+'</span>'
          +'<span class="log-time">'+(l.version?esc(l.version)+' · ':'')+esc(fmtTime(l.ts))+'</span></div>'
          +(l.detail?'<div class="log-detail mono">'+esc(l.detail)+'</div>':'')
          +(l.ua?'<div class="log-time">'+esc(l.ua)+'</div>':'')
          +'</div>';
      }).join('')+'</div>';
    }

    var evs=d.events||[];
    var ep=document.getElementById('eventsPane');
    if(!evs.length){
      ep.innerHTML='<div class="empty">暂无活动记录</div>';
    }else{
      ep.innerHTML='<div class="table-wrap"><table><thead><tr><th>时间</th><th>账号</th><th>类型</th><th>详情</th></tr></thead><tbody>'
        +evs.map(function(ev){
          return '<tr><td>'+esc(fmtTime(ev.ts))+'</td><td>'+esc(ev.username)+'</td><td><span class="pill">'+esc(ev.kind)+'</span></td><td>'+esc(ev.detail||'—')+'</td></tr>';
        }).join('')+'</tbody></table></div>';
    }
  }

  function loadStatus(){
    var btn=document.getElementById('btnRefresh');
    if(btn)btn.disabled=true;
    return fetch('/api/admin/status',{credentials:'same-origin'})
      .then(function(r){
        if(r.status===401){location.replace('/login');return null}
        if(r.status===403){showToast('仅主账号可查看');return null}
        return r.json();
      })
      .then(function(j){if(j&&j.ok)renderStatus(j)})
      .catch(function(){showToast('读取诊断状态失败')})
      .finally(function(){if(btn)btn.disabled=false});
  }

  function runProbe(singleId){
    var btn=document.getElementById('btnProbeAll');
    var sum=document.getElementById('probeSummary');
    if(!singleId&&btn){btn.disabled=true;btn.textContent='检测中…'}
    if(sum&&!singleId){sum.className='pill';sum.textContent='正在并发探测 11 条链路…'}
    return fetch('/api/admin/probe',{
      method:'POST',
      credentials:'same-origin',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify(singleId?{id:singleId}:{})
    })
      .then(function(r){return r.json()})
      .then(function(j){
        if(!j||!j.ok){showToast('探测失败');return}
        (j.results||[]).forEach(function(item){probeState[item.id]=item});
        renderProbes();
        var vals=Object.keys(probeState).map(function(k){return probeState[k]});
        var okN=vals.filter(function(x){return x.status==='ok'}).length;
        var warnN=vals.filter(function(x){return x.status==='warn'}).length;
        var errN=vals.filter(function(x){return x.status==='error'}).length;
        if(sum){
          sum.className='pill '+(errN>0?'err':warnN>0?'warn':'ok');
          sum.textContent=okN+' 正常'+(warnN?' · '+warnN+' 限流/偏慢':'')+(errN?' · '+errN+' 异常':'')+' · '+fmtTime(j.checkedAt);
        }
      })
      .catch(function(){showToast('网络错误，探测中断')})
      .finally(function(){if(!singleId&&btn){btn.disabled=false;btn.textContent='立即检测全部'}});
  }

  function clearCache(payload,label){
    fetch('/api/admin/cache/clear',{
      method:'POST',credentials:'same-origin',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify(payload)
    }).then(function(r){return r.json()}).then(function(j){
      if(j&&j.ok){showToast(label+'（已清除 '+(j.deleted||0)+' 条）');loadStatus()}
      else showToast('清理失败');
    }).catch(function(){showToast('请求失败')});
  }

  document.getElementById('btnRefresh').addEventListener('click',function(){loadStatus().then(function(){showToast('已刷新状态')})});
  document.getElementById('btnProbeAll').addEventListener('click',function(){runProbe('')});
  document.getElementById('btnClearQuotes').addEventListener('click',function(){clearCache({prefix:'quote:'},'已清理行情缓存')});
  document.getElementById('btnClearAllCache').addEventListener('click',function(){
    if(!confirm('确认清空全部 D1 market_cache？清空后下次访问会自动重新回源抓取。'))return;
    clearCache({all:true},'已清空全部缓存');
  });
  document.getElementById('btnClearLogs').addEventListener('click',function(){
    if(!confirm('确认清空前端报错日志？'))return;
    fetch('/api/admin/logs/clear',{method:'POST',credentials:'same-origin'})
      .then(function(r){return r.json()})
      .then(function(j){if(j&&j.ok){showToast('已清空日志');loadStatus()}})
      .catch(function(){showToast('清空失败')});
  });

  document.getElementById('probeGrid').addEventListener('click',function(e){
    var b=e.target&&e.target.closest('[data-probe-one]');
    if(!b)return;
    b.disabled=true;
    runProbe(b.getAttribute('data-probe-one')).finally(function(){b.disabled=false});
  });

  document.getElementById('cacheTableWrap').addEventListener('click',function(e){
    var b=e.target&&e.target.closest('[data-del-key]');
    if(!b)return;
    clearCache({key:b.getAttribute('data-del-key')},'已删除缓存键');
  });

  document.querySelectorAll('.seg button').forEach(function(btn){
    btn.addEventListener('click',function(){
      var tab=btn.getAttribute('data-tab');
      document.querySelectorAll('.seg button').forEach(function(x){
        var on=x===btn;x.classList.toggle('active',on);x.setAttribute('aria-selected',String(on));
      });
      document.getElementById('logsPane').hidden=tab!=='logs';
      document.getElementById('eventsPane').hidden=tab!=='events';
      document.getElementById('btnClearLogs').hidden=tab!=='logs';
    });
  });

  renderProbes();
  loadStatus();
})();
</script>
</body>
</html>`;
}

export function adminPageResponse(username) {
  return new Response(adminPageHTML(username), {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store, max-age=0',
      'X-Robots-Tag': 'noindex',
    },
  });
}

export function forbiddenPage() {
  return new Response(`<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex">
<title>无权访问 · My Portfolio</title>
<style>
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:#f2f2f7;color:#1d1d1f;font:15px -apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI","PingFang SC",sans-serif;text-align:center}
@media (prefers-color-scheme:dark){body{background:#000;color:#f5f5f7}p{color:#a1a1a6}}
main{max-width:300px}
strong{font-size:17px;font-weight:600}
p{margin:10px 0 0;color:#6e6e73;font-size:14px;line-height:1.6}
a{display:inline-block;margin-top:18px;min-height:44px;line-height:44px;padding:0 20px;border-radius:12px;background:#147a4b;color:#fff;text-decoration:none;font-weight:600;font-size:14px}
</style>
</head>
<body>
<main>
<strong>仅主账号可访问</strong>
<p>系统诊断台包含服务端缓存与探针控制，请使用主账号登录查看。</p>
<a href="/">返回仪表盘</a>
</main>
</body>
</html>`, {
    status: 403,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store, max-age=0',
      'X-Robots-Tag': 'noindex',
    },
  });
}
