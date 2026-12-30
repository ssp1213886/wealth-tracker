// 主账号专属系统诊断页（/admin）：由 Worker 内联返回，零增重主 App 体积。
// 严格对齐主站 Apple iOS 26 视觉语言（翡翠磨砂 Hero 卡、Inset-Grouped 列表、ETF 品牌色、完整 iOS 安全区适配）。

export function adminPageHTML(username) {
  const userLabel = String(username || '').replace(/[<>&"']/g, '');
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,viewport-fit=cover">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="theme-color" content="#f2f2f7" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#000000" media="(prefers-color-scheme: dark)">
<meta name="robots" content="noindex">
<title>系统诊断 · My Portfolio</title>
<script>(function(){try{var t=localStorage.getItem('wealth_dashboard_v2_theme');var dark=t==='dark'||(t!=='light'&&window.matchMedia&&window.matchMedia('(prefers-color-scheme:dark)').matches);document.documentElement.dataset.theme=dark?'dark':'light'}catch(e){}})();</script>
<style>
:root{
  --bg:#f2f2f7;--card:#ffffff;--soft:#f5f5f7;--soft-2:#ebebf0;
  --fg:#1d1d1f;--fg2:#6e6e73;--muted:#86868b;
  --rule:rgba(60,60,67,.12);
  --accent:#147a4b;--accent-soft:rgba(20,122,75,.11);
  --ok:#16994a;--ok-soft:rgba(22,153,74,.11);
  --warn:#c97206;--warn-soft:rgba(217,119,6,.12);
  --danger:#d93025;--danger-soft:rgba(217,48,37,.11);
  --qqqm:#2563eb;--vgt:#7c3aed;--smh:#ea580c;
  --glass:rgba(246,247,249,.82);
  --hero-bg:linear-gradient(140deg,rgba(20,122,75,.14) 0%,rgba(20,122,75,.05) 55%,rgba(255,255,255,.92) 100%);
  --hero-border:rgba(20,122,75,.18);
  --shadow:0 2px 14px rgba(15,23,42,.04);
  --font-text:-apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI Variable Text","Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei UI",sans-serif;
  --font-display:-apple-system,BlinkMacSystemFont,"SF Pro Display","Segoe UI Variable Display","Segoe UI","PingFang SC",sans-serif;
}
[data-theme="dark"]{
  --bg:#000000;--card:#1c1c1e;--soft:#2c2c2e;--soft-2:#3a3a3c;
  --fg:#f5f5f7;--fg2:#a1a1a6;--muted:#8e8e93;
  --rule:rgba(84,84,88,.48);
  --accent:#34d380;--accent-soft:rgba(52,211,128,.15);
  --ok:#30d158;--ok-soft:rgba(48,209,88,.16);
  --warn:#ff9f0a;--warn-soft:rgba(255,159,10,.16);
  --danger:#ff453a;--danger-soft:rgba(255,69,58,.16);
  --qqqm:#60a5fa;--vgt:#a78bfa;--smh:#fb923c;
  --glass:rgba(22,22,24,.82);
  --hero-bg:linear-gradient(140deg,rgba(52,211,128,.18) 0%,rgba(52,211,128,.06) 55%,rgba(28,28,30,.96) 100%);
  --hero-border:rgba(52,211,128,.24);
  --shadow:0 2px 18px rgba(0,0,0,.38);
}
*{box-sizing:border-box;margin:0;padding:0;-webkit-tap-highlight-color:transparent}
body{
  min-height:100dvh;
  background:var(--bg);
  color:var(--fg);
  font:14px/1.5 var(--font-text);
  -webkit-text-size-adjust:100%;
  padding-bottom:calc(40px + env(safe-area-inset-bottom, 0px));
}
@media (min-resolution:2dppx){body{-webkit-font-smoothing:antialiased}}

/* Top Bar with Full iOS Safe-Area Support */
.topbar{
  position:sticky;top:0;z-index:30;
  padding-top:env(safe-area-inset-top, 0px);
  padding-left:env(safe-area-inset-left, 0px);
  padding-right:env(safe-area-inset-right, 0px);
  background:var(--glass);
  backdrop-filter:saturate(180%) blur(22px);
  -webkit-backdrop-filter:saturate(180%) blur(22px);
  border-bottom:.5px solid var(--rule);
}
.topbar-inner{
  max-width:1160px;margin:0 auto;padding:10px 24px;
  display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:12px;
}
.tb-left{display:flex;align-items:center;gap:10px;min-width:0}
.tb-center{display:flex;align-items:center;justify-content:center;gap:8px;min-width:0}
.tb-right{display:flex;align-items:center;justify-content:flex-end;gap:8px}
.brand-mark{display:inline-flex;align-items:center;gap:8px;text-decoration:none;color:var(--fg)}
.brand-bars{
  width:28px;height:28px;border-radius:9px;background:var(--accent);
  display:inline-flex;align-items:flex-end;justify-content:center;gap:2.5px;padding:6px 5px;flex-shrink:0;
}
[data-theme="dark"] .brand-bars{background:#189457}
.brand-bars i{width:2.5px;border-radius:2px;background:#fff;display:block}
.brand-bars i:nth-child(1){height:5px;opacity:.72}
.brand-bars i:nth-child(2){height:9px;opacity:.86}
.brand-bars i:nth-child(3){height:12px;opacity:.94}
.brand-bars i:nth-child(4){height:15px}
.brand-name{font-size:15px;font-weight:700;letter-spacing:-.02em;font-family:var(--font-display)}
.tb-title{font-size:16px;font-weight:700;letter-spacing:-.02em;font-family:var(--font-display);white-space:nowrap}
.tb-who{font-size:12px;font-weight:500;color:var(--muted);padding:2px 8px;border-radius:999px;background:var(--soft)}
.back-btn{
  display:inline-flex;align-items:center;gap:4px;min-height:36px;padding:0 13px;
  border-radius:999px;background:var(--card);border:.5px solid var(--rule);
  color:var(--fg);text-decoration:none;font-size:13px;font-weight:600;white-space:nowrap;
  transition:transform .12s ease,opacity .15s ease;
}
.back-btn:active{transform:scale(.96)}
.back-btn svg{width:15px;height:15px;stroke:currentColor;fill:none;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}
.icon-btn{
  width:36px;height:36px;border-radius:999px;border:.5px solid var(--rule);
  background:var(--card);color:var(--fg);display:inline-flex;align-items:center;justify-content:center;
  cursor:pointer;flex-shrink:0;transition:transform .12s ease,opacity .15s ease;
}
.icon-btn:active{transform:scale(.94)}
.icon-btn:disabled{opacity:.45;cursor:default}
.icon-btn svg{width:16px;height:16px;stroke:currentColor;fill:none;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
.icon-btn.is-spin svg{animation:spin .7s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
.tb-mobile-back{display:none}

/* Main Container */
.wrap{max-width:1160px;margin:20px auto 0;padding:0 24px;display:flex;flex-direction:column;gap:18px}

/* KPI Bento Row */
.kpi-grid{display:grid;grid-template-columns:1.25fr 1fr 1fr 1fr;gap:14px}
.card{
  background:var(--card);border-radius:22px;border:.5px solid var(--rule);
  box-shadow:var(--shadow);padding:20px 22px;
}
.kpi{padding:18px 20px;display:flex;flex-direction:column;justify-content:space-between;gap:10px;min-height:118px}
.kpi-hero{background:var(--hero-bg);border-color:var(--hero-border)}
.kpi-top{display:flex;align-items:center;justify-content:space-between;gap:8px}
.kpi-label{font-size:13px;font-weight:500;color:var(--fg2)}
.kpi-val{
  font-size:26px;font-weight:700;letter-spacing:-.025em;line-height:1.15;
  font-variant-numeric:tabular-nums;font-family:var(--font-display);
  display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;
}
.kpi-val small{font-size:13px;font-weight:600;color:var(--fg2);font-family:var(--font-text);letter-spacing:0}
.kpi-sub{font-size:12px;color:var(--muted);display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-variant-numeric:tabular-nums}
.sec-dots{display:flex;align-items:center;gap:10px;flex-wrap:nowrap;overflow:hidden}
.sec-dot-item{display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:500;color:var(--fg2);white-space:nowrap}

/* Shared Badges & Buttons */
.dot{width:7px;height:7px;border-radius:50%;display:inline-block;background:var(--muted);flex-shrink:0}
.dot.ok{background:var(--ok)}
.dot.warn{background:var(--warn)}
.dot.err{background:var(--danger)}
.pill{
  display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:999px;
  font-size:12px;font-weight:600;background:var(--soft);color:var(--fg2);font-variant-numeric:tabular-nums;white-space:nowrap;
}
.pill.ok{background:var(--ok-soft);color:var(--ok)}
.pill.warn{background:var(--warn-soft);color:var(--warn)}
.pill.err{background:var(--danger-soft);color:var(--danger)}
.btn{
  display:inline-flex;align-items:center;justify-content:center;gap:6px;
  min-height:34px;padding:0 14px;border-radius:999px;border:.5px solid var(--rule);
  background:var(--card);color:var(--fg);font:inherit;font-size:13px;font-weight:600;
  cursor:pointer;white-space:nowrap;transition:transform .12s ease,opacity .15s ease;
}
.btn:active{transform:scale(.97)}
.btn:disabled{opacity:.48;cursor:default}
.btn-pri{background:var(--accent);color:#fff;border-color:transparent}
[data-theme="dark"] .btn-pri{color:#031a0d}
.btn-soft{background:var(--soft);border-color:transparent;color:var(--fg2)}
.btn-danger{background:var(--danger-soft);border-color:transparent;color:var(--danger)}
.btn-sm{min-height:30px;padding:0 11px;font-size:12px}

/* Section Headers */
.sec-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:14px}
.sec-title{display:flex;align-items:center;gap:8px;min-width:0;flex-wrap:wrap}
.sec-title h2{font-size:16px;font-weight:700;letter-spacing:-.015em;white-space:nowrap}
.sec-actions{display:flex;align-items:center;gap:8px;flex-shrink:0}

/* Upstream API Probes (Apple Inset-Grouped Grid) */
.probe-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;align-items:start}
.pg-card{background:var(--soft);border-radius:16px;padding:12px 14px}
.pg-head{display:flex;align-items:center;justify-content:space-between;padding:0 2px 8px;font-size:12px;font-weight:600;color:var(--fg2)}
.pg-list{background:var(--card);border-radius:13px;border:.5px solid var(--rule);overflow:hidden}
.probe-row{
  position:relative;display:flex;align-items:center;justify-content:space-between;gap:10px;
  padding:11px 12px;min-height:50px;
}
.probe-row+.probe-row::before{content:"";position:absolute;top:0;left:12px;right:12px;height:.5px;background:var(--rule)}
.pr-left{min-width:0;display:flex;flex-direction:column;gap:2px}
.pr-top{display:flex;align-items:center;gap:7px;min-width:0}
.pr-name{font-size:13px;font-weight:600;color:var(--fg);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pr-role{font-size:11px;font-weight:500;color:var(--muted);padding:1px 6px;border-radius:6px;background:var(--soft);flex-shrink:0}
.pr-note{font-size:12px;color:var(--fg2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pr-note.is-warn{color:var(--warn)}
.pr-note.is-err{color:var(--danger)}
.pr-right{display:flex;align-items:center;gap:8px;flex-shrink:0;font-variant-numeric:tabular-nums}
.pr-stat{text-align:right;line-height:1.3}
.pr-sample{display:block;font-size:13px;font-weight:600;color:var(--fg)}
.pr-lat{display:block;font-size:12px;color:var(--muted)}
.retest-btn{
  width:28px;height:28px;border-radius:999px;border:0;background:var(--soft);color:var(--fg2);
  display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex-shrink:0;
  transition:transform .12s ease,opacity .15s ease;
}
.retest-btn:active{transform:scale(.9)}
.retest-btn:disabled{opacity:.4}
.retest-btn svg{width:13px;height:13px;stroke:currentColor;fill:none;stroke-width:2.1;stroke-linecap:round;stroke-linejoin:round}

/* ETF Holdings Cards */
.etf-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-bottom:14px}
.etf-card{
  background:var(--soft);border-radius:16px;padding:14px 16px;
  display:flex;flex-direction:column;gap:8px;border:.5px solid var(--rule);
}
.etf-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
.etf-id{display:inline-flex;align-items:center;gap:7px;font-size:15px;font-weight:700;letter-spacing:-.01em}
.etf-dot{width:8px;height:8px;border-radius:50%;flex-shrink:0}
.etf-dot.QQQM{background:var(--qqqm)}
.etf-dot.VGT{background:var(--vgt)}
.etf-dot.SMH{background:var(--smh)}
.etf-meta{font-size:12px;color:var(--fg2);line-height:1.5;font-variant-numeric:tabular-nums}
.etf-chips{display:flex;flex-wrap:wrap;gap:5px;padding-top:4px}
.etf-chip{font-size:11px;font-weight:600;color:var(--fg2);background:var(--card);border:.5px solid var(--rule);border-radius:7px;padding:2px 7px;font-variant-numeric:tabular-nums}

/* Compact Cache Summary + Collapsible Detail */
.cache-strip{
  display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;
  padding:12px 14px;border-radius:14px;background:var(--soft);
}
.cache-cats{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.cache-details{margin-top:10px}
.cache-details summary{
  list-style:none;display:inline-flex;align-items:center;gap:6px;cursor:pointer;
  font-size:13px;font-weight:600;color:var(--fg2);padding:4px 2px;user-select:none;
}
.cache-details summary::-webkit-details-marker{display:none}
.cache-details summary::after{
  content:"";width:6px;height:6px;border-right:1.8px solid currentColor;border-bottom:1.8px solid currentColor;
  transform:rotate(-45deg);transition:transform .18s ease;margin-left:2px;
}
.cache-details[open] summary::after{transform:rotate(45deg) translateY(-1px)}
.cache-list{
  margin-top:10px;border-radius:14px;border:.5px solid var(--rule);overflow:hidden;background:var(--card);
}
.cache-row{
  position:relative;display:flex;align-items:center;justify-content:space-between;gap:10px;
  padding:9px 14px;font-size:13px;font-variant-numeric:tabular-nums;
}
.cache-row+.cache-row::before{content:"";position:absolute;top:0;left:14px;right:14px;height:.5px;background:var(--rule)}
.cr-main{min-width:0;display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.cr-key{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;font-weight:600;color:var(--fg);word-break:break-all}
.cr-meta{font-size:12px;color:var(--muted);white-space:nowrap}

/* Console-Style Collapsible Logs & Events */
.seg{display:inline-flex;padding:3px;border-radius:999px;background:var(--soft);gap:2px}
.seg button{
  border:0;background:transparent;color:var(--fg2);font:inherit;font-size:13px;font-weight:600;
  padding:5px 14px;border-radius:999px;cursor:pointer;white-space:nowrap;
}
.seg button.active{background:var(--card);color:var(--fg);box-shadow:0 1px 4px rgba(15,23,42,.08)}
.log-group{border-radius:14px;border:.5px solid var(--rule);overflow:hidden;background:var(--card)}
.log-row{position:relative}
.log-row+.log-row::before{content:"";position:absolute;top:0;left:14px;right:14px;height:.5px;background:var(--rule)}
.log-row summary{
  list-style:none;cursor:pointer;padding:11px 14px;
  display:flex;align-items:center;justify-content:space-between;gap:10px;
}
.log-row summary::-webkit-details-marker{display:none}
.lr-msg{font-size:13px;font-weight:600;color:var(--fg);min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lr-right{display:flex;align-items:center;gap:7px;flex-shrink:0;font-size:12px;color:var(--muted);font-variant-numeric:tabular-nums}
.lr-body{
  padding:0 14px 12px;display:flex;flex-direction:column;gap:6px;
}
.lr-stack{
  padding:10px 12px;border-radius:10px;background:var(--soft);
  font:12px/1.5 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:var(--fg2);
  word-break:break-all;white-space:pre-wrap;max-height:180px;overflow:auto;
}
.lr-ua{font-size:12px;color:var(--muted);word-break:break-word}
.more-btn{
  width:100%;margin-top:10px;min-height:38px;border-radius:12px;border:0;
  background:var(--soft);color:var(--fg2);font:inherit;font-size:13px;font-weight:600;cursor:pointer;
}
.ev-row{
  position:relative;display:flex;align-items:center;justify-content:space-between;gap:10px;
  padding:10px 14px;font-size:13px;
}
.ev-row+.ev-row::before{content:"";position:absolute;top:0;left:14px;right:14px;height:.5px;background:var(--rule)}
.ev-left{display:flex;align-items:center;gap:8px;min-width:0}
.ev-text{color:var(--fg);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ev-time{font-size:12px;color:var(--muted);flex-shrink:0;font-variant-numeric:tabular-nums}
.empty{padding:28px 16px;text-align:center;color:var(--muted);font-size:13px}

/* Toast */
.toast{
  position:fixed;left:50%;bottom:calc(24px + env(safe-area-inset-bottom, 0px));
  transform:translateX(-50%) translateY(14px);opacity:0;pointer-events:none;
  background:var(--fg);color:var(--card);padding:9px 16px;border-radius:999px;
  font-size:13px;font-weight:600;box-shadow:0 8px 24px rgba(0,0,0,.22);
  transition:opacity .18s ease,transform .18s ease;z-index:50;white-space:nowrap;
}
.toast.show{opacity:1;transform:translateX(-50%) translateY(0)}

/* Tablet */
@media (max-width:960px){
  .kpi-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
  .probe-grid,.etf-grid{grid-template-columns:1fr}
}

/* Mobile iOS Native Layout (<= 640px) */
@media (max-width:640px){
  .topbar-inner{padding:8px 14px 10px;gap:8px}
  .tb-desktop-brand,.tb-desktop-back,.tb-who{display:none}
  .tb-mobile-back{display:inline-flex}
  .wrap{padding:0 14px;margin-top:12px;gap:12px}
  .card{padding:15px 14px;border-radius:20px}
  .kpi-grid{grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
  .kpi-hero{grid-column:1 / -1;min-height:auto;padding:15px 16px;gap:6px}
  .kpi:not(.kpi-hero){min-height:auto;padding:12px 11px;gap:4px;border-radius:16px}
  .kpi:not(.kpi-hero) .kpi-label{font-size:12px}
  .kpi:not(.kpi-hero) .kpi-val{font-size:19px}
  .kpi:not(.kpi-hero) .kpi-sub{display:none}
  .kpi-hero .kpi-val{font-size:22px}
  .sec-head{margin-bottom:10px}
  .sec-title h2{font-size:15px}
  .pg-card{padding:10px}
  .probe-row{padding:10px}
  .pr-sample{font-size:12px}
  .pr-lat{font-size:11px}
  .cache-strip{padding:10px 12px}
  .cache-row{flex-direction:column;align-items:flex-start;gap:6px}
  .cache-row .btn-sm{align-self:flex-end}
  .lr-msg{font-size:13px}
}
@media (hover:hover) and (pointer:fine){
  .back-btn:hover,.icon-btn:hover,.btn:hover,.retest-btn:hover,.more-btn:hover{opacity:.86}
}
</style>
</head>
<body>
<header class="topbar">
  <div class="topbar-inner">
    <div class="tb-left">
      <a class="brand-mark tb-desktop-brand" href="/">
        <span class="brand-bars" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
        <span class="brand-name">My Portfolio</span>
      </a>
      <a class="back-btn tb-mobile-back" href="/"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>仪表盘</a>
    </div>
    <div class="tb-center">
      <span class="tb-title">系统诊断</span>
      ${userLabel ? `<span class="tb-who">${userLabel}</span>` : ''}
    </div>
    <div class="tb-right">
      <a class="back-btn tb-desktop-back" href="/"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>返回仪表盘</a>
      <button type="button" class="icon-btn" id="btnTheme" aria-label="切换明暗主题" title="切换明暗主题">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.42-1.42M17.66 6.34l1.41-1.41"/></svg>
      </button>
      <button type="button" class="icon-btn" id="btnRefresh" aria-label="刷新状态" title="刷新状态">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></svg>
      </button>
    </div>
  </div>
</header>

<main class="wrap">
  <section class="kpi-grid">
    <div class="card kpi kpi-hero">
      <div class="kpi-top"><span class="kpi-label">系统与数据库</span><span class="dot" id="kpiDbDot"></span></div>
      <div class="kpi-val" id="kpiDbVal">检测中…</div>
      <div class="kpi-sub" id="kpiDbSub">正在读取 D1 状态</div>
    </div>
    <div class="card kpi">
      <div class="kpi-top"><span class="kpi-label">密钥就绪</span><span class="dot" id="kpiSecDot"></span></div>
      <div class="kpi-val" id="kpiSecretVal">—</div>
      <div class="kpi-sub"><div class="sec-dots" id="kpiSecrets"></div></div>
    </div>
    <div class="card kpi">
      <div class="kpi-top"><span class="kpi-label">成分股同步</span><span class="dot" id="kpiHoldDot"></span></div>
      <div class="kpi-val" id="kpiHoldVal">—</div>
      <div class="kpi-sub" id="kpiHoldSub">QQQM · VGT · SMH</div>
    </div>
    <div class="card kpi">
      <div class="kpi-top"><span class="kpi-label">前端报错</span><span class="dot" id="kpiLogDot"></span></div>
      <div class="kpi-val" id="kpiLogVal">—</div>
      <div class="kpi-sub" id="kpiLogSub">D1 异常日志</div>
    </div>
  </section>

  <section class="card">
    <div class="sec-head">
      <div class="sec-title">
        <h2>上游 API 探针</h2>
        <span class="pill" id="probeSummary">未检测</span>
      </div>
      <div class="sec-actions">
        <button type="button" class="btn btn-pri" id="btnProbeAll">检测全部</button>
      </div>
    </div>
    <div class="probe-grid" id="probeGrid"></div>
  </section>

  <section class="card">
    <div class="sec-head">
      <div class="sec-title">
        <h2>ETF 成分股与缓存</h2>
        <span class="pill" id="cacheTotalPill">0 条</span>
      </div>
      <div class="sec-actions">
        <button type="button" class="btn btn-soft btn-sm" id="btnClearQuotes">清行情</button>
        <button type="button" class="btn btn-danger btn-sm" id="btnClearAllCache">清空</button>
      </div>
    </div>
    <div class="etf-grid" id="holdingsGrid"></div>
    <div class="cache-strip">
      <div class="cache-cats" id="cacheCats"></div>
    </div>
    <details class="cache-details" id="cacheDetails">
      <summary id="cacheSummaryLabel">查看最近缓存明细</summary>
      <div class="cache-list" id="cacheList"></div>
    </details>
  </section>

  <section class="card">
    <div class="sec-head">
      <div class="sec-title">
        <div class="seg" role="tablist">
          <button type="button" class="active" data-tab="logs" role="tab" aria-selected="true" id="tabLogsBtn">报错日志</button>
          <button type="button" data-tab="events" role="tab" aria-selected="false" id="tabEventsBtn">最近活动</button>
        </div>
      </div>
      <div class="sec-actions">
        <button type="button" class="btn btn-danger btn-sm" id="btnClearLogs">清空日志</button>
      </div>
    </div>
    <div id="logsPane"></div>
    <div id="eventsPane" hidden></div>
  </section>
</main>

<div class="toast" id="toast"></div>

<script>
(function(){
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
    {id:'stockanalysis',name:'StockAnalysis',group:'成分股与市值',role:'回源'},
    {id:'nasdaq',name:'Nasdaq API',group:'成分股与市值',role:'市值'}
  ];
  var RETRY_SVG='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></svg>';
  var probeState={};
  var allLogs=[];
  var showAllLogs=false;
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
      var items=groups[g];
      var okInG=items.filter(function(it){return probeState[it.id]&&probeState[it.id].status==='ok'}).length;
      var testedInG=items.filter(function(it){return !!probeState[it.id]}).length;
      var headRight=testedInG?(okInG+'/'+items.length+' 正常'):(items.length+' 源');
      var rows=items.map(function(item){
        var st=probeState[item.id];
        var dotCls=!st?'':st.status==='ok'?'ok':st.status==='warn'?'warn':st.status==='error'?'err':'';
        var showNote=st&&(st.status==='warn'||st.status==='error'||st.status==='unconfigured');
        var noteCls=st&&st.status==='warn'?' is-warn':st&&st.status==='error'?' is-err':'';
        var statHtml='';
        if(st){
          var latStr=[st.httpStatus&&st.status!=='ok'?('HTTP '+st.httpStatus):'',st.latencyMs?(st.latencyMs+'ms'):''].filter(Boolean).join(' · ');
          statHtml='<div class="pr-stat">'
            +(st.sample?'<span class="pr-sample">'+esc(st.sample)+'</span>':'')
            +'<span class="pr-lat">'+esc(latStr||'—')+'</span></div>';
        }
        return '<div class="probe-row">'
          +'<div class="pr-left"><div class="pr-top"><span class="dot '+dotCls+'"></span><span class="pr-name">'+esc(item.name)+'</span><span class="pr-role">'+esc(item.role)+'</span></div>'
          +(showNote?'<div class="pr-note'+noteCls+'">'+esc(st.detail||'')+'</div>':'')
          +'</div>'
          +'<div class="pr-right">'+statHtml+'<button type="button" class="retest-btn" data-probe-one="'+esc(item.id)+'" aria-label="检测 '+esc(item.name)+'" title="单独检测">'+RETRY_SVG+'</button></div>'
          +'</div>';
      }).join('');
      html+='<div class="pg-card"><div class="pg-head"><span>'+esc(g)+'</span><span>'+esc(headRight)+'</span></div><div class="pg-list">'+rows+'</div></div>';
    });
    grid.innerHTML=html;
  }

  function renderLogs(){
    var lp=document.getElementById('logsPane');
    if(!allLogs.length){
      lp.innerHTML='<div class="empty">运行平稳，暂无前端报错</div>';
      return;
    }
    var visible=showAllLogs?allLogs:allLogs.slice(0,6);
    var rows=visible.map(function(l){
      return '<details class="log-row"><summary><span class="lr-msg">'+esc(l.message)+'</span>'
        +'<span class="lr-right">'+(l.version?'<span class="pill">'+esc(l.version)+'</span>':'')+'<span>'+esc(fmtTime(l.ts))+'</span></span></summary>'
        +'<div class="lr-body">'
        +(l.detail?'<div class="lr-stack">'+esc(l.detail)+'</div>':'')
        +(l.ua?'<div class="lr-ua">'+esc(l.ua)+'</div>':'')
        +'</div></details>';
    }).join('');
    var moreBtn=(!showAllLogs&&allLogs.length>6)
      ?'<button type="button" class="more-btn" id="btnMoreLogs">展开其余 '+(allLogs.length-6)+' 条历史日志</button>'
      :(showAllLogs&&allLogs.length>6?'<button type="button" class="more-btn" id="btnMoreLogs">收起历史日志</button>':'');
    lp.innerHTML='<div class="log-group">'+rows+'</div>'+moreBtn;
    var mb=document.getElementById('btnMoreLogs');
    if(mb)mb.addEventListener('click',function(){showAllLogs=!showAllLogs;renderLogs()});
  }

  function renderStatus(d){
    var dbOk=!!(d.db&&d.db.ok);
    document.getElementById('kpiDbDot').className='dot '+(dbOk?'ok':'err');
    document.getElementById('kpiDbVal').innerHTML=dbOk
      ?('运行正常<small>'+(d.db.latencyMs!=null?d.db.latencyMs+'ms':'')+'</small>')
      :'连接异常';
    var c=d.counts||{};
    document.getElementById('kpiDbSub').textContent=dbOk
      ?('D1 正常 · 账号 '+(c.accounts||0)+' · 同步项 '+(c.data||0)+' · 快照 '+(c.snapshots||0))
      :(d.db&&d.db.error||'数据库不可用');

    var sec=d.secrets||{};
    var secItems=[
      {label:'AUTH',ok:!!sec.authToken},
      {label:'FINNHUB',ok:!!sec.finnhubApiKey},
      {label:'HOLDINGS',ok:!!sec.holdingsSyncToken}
    ];
    var secReady=secItems.filter(function(x){return x.ok}).length;
    document.getElementById('kpiSecDot').className='dot '+(secReady===secItems.length?'ok':'warn');
    document.getElementById('kpiSecretVal').textContent=secReady+' / '+secItems.length;
    document.getElementById('kpiSecrets').innerHTML=secItems.map(function(x){
      return '<span class="sec-dot-item"><i class="dot '+(x.ok?'ok':'')+'"></i>'+esc(x.label)+'</span>';
    }).join('');

    var hs=d.holdings||[];
    var freshCount=hs.filter(function(x){return x.present&&x.fresh}).length;
    document.getElementById('kpiHoldDot').className='dot '+(freshCount===hs.length&&hs.length?'ok':freshCount>0?'warn':'err');
    document.getElementById('kpiHoldVal').innerHTML=freshCount+' / '+hs.length+(freshCount===hs.length?'<small>新鲜</small>':'');
    var newest=hs.reduce(function(mx,x){return Math.max(mx,Number(x.updatedAt)||0)},0);
    document.getElementById('kpiHoldSub').textContent=newest?('最近写入 '+fmtTime(newest)):'尚无同步记录';

    allLogs=d.errorLogs||[];
    var logCount=Number(c.logs)||allLogs.length;
    var recent7d=allLogs.filter(function(l){return (Date.now()-(Number(l.ts)||0))<7*86400000}).length;
    document.getElementById('kpiLogDot').className='dot '+(recent7d===0?(logCount===0?'ok':''):'warn');
    document.getElementById('kpiLogVal').textContent=String(logCount);
    document.getElementById('kpiLogSub').textContent=logCount===0?'近 7 天 0 报错':(recent7d===0?'近 7 天 0 新增 · 均为历史':'近 7 天新增 '+recent7d+' 条');
    document.getElementById('tabLogsBtn').textContent='报错日志'+(logCount?' ('+logCount+')':'');
    renderLogs();

    document.getElementById('holdingsGrid').innerHTML=hs.map(function(h){
      var pill=h.present?(h.fresh?'<span class="pill ok">新鲜</span>':'<span class="pill warn">已过期</span>'):'<span class="pill err">缺失</span>';
      var chips=(h.top3||[]).map(function(t){return '<span class="etf-chip">'+esc(t)+'</span>'}).join('');
      return '<div class="etf-card">'
        +'<div class="etf-head"><span class="etf-id"><i class="etf-dot '+esc(h.symbol)+'"></i>'+esc(h.symbol)+'</span>'+pill+'</div>'
        +'<div class="etf-meta">'+esc(h.count||0)+' 只成分股 · '+esc(h.source||'—')+'<br>榜单 '+esc(h.asOf||'—')+' · '+esc(fmtAge(h.ageMs))+'同步</div>'
        +(chips?'<div class="etf-chips">'+chips+'</div>':'')
        +'</div>';
    }).join('');

    var cs=d.cacheSummary||{};
    document.getElementById('cacheTotalPill').textContent=(c.marketCache||0)+' 条';
    var catMap=[['holdings','成分股'],['quote','行情'],['fx','汇率'],['price','日线'],['marketcap','市值'],['other','其他']];
    document.getElementById('cacheCats').innerHTML=catMap.filter(function(p){return (cs[p[0]]||0)>0}).map(function(pair){
      return '<span class="pill">'+pair[1]+' '+cs[pair[0]]+'</span>';
    }).join('')||'<span class="pill">当前为空</span>';

    var rc=d.recentCache||[];
    document.getElementById('cacheSummaryLabel').textContent=rc.length?('查看最近 '+rc.length+' 条缓存明细'):'暂无缓存明细';
    var cl=document.getElementById('cacheList');
    if(!rc.length){
      cl.innerHTML='<div class="empty">D1 market_cache 当前为空</div>';
    }else{
      cl.innerHTML=rc.map(function(r){
        return '<div class="cache-row"><div class="cr-main"><span class="cr-key">'+esc(r.key)+'</span>'
          +'<span class="cr-meta">'+esc(r.source)+' · '+esc(fmtTime(r.updatedAt))+' · '+esc(fmtBytes(r.sizeBytes))+'</span></div>'
          +'<button type="button" class="btn btn-soft btn-sm" data-del-key="'+esc(r.key)+'">清除</button></div>';
      }).join('');
    }

    var evs=d.events||[];
    document.getElementById('tabEventsBtn').textContent='最近活动'+(evs.length?' ('+evs.length+')':'');
    var ep=document.getElementById('eventsPane');
    if(!evs.length){
      ep.innerHTML='<div class="empty">暂无活动记录</div>';
    }else{
      ep.innerHTML='<div class="log-group">'+evs.map(function(ev){
        return '<div class="ev-row"><div class="ev-left"><span class="pill">'+esc(ev.kind)+'</span><span class="ev-text"><strong>'+esc(ev.username)+'</strong> · '+esc(ev.detail||'—')+'</span></div><span class="ev-time">'+esc(fmtTime(ev.ts))+'</span></div>';
      }).join('')+'</div>';
    }
  }

  function loadStatus(){
    var btn=document.getElementById('btnRefresh');
    if(btn){btn.disabled=true;btn.classList.add('is-spin')}
    return fetch('/api/admin/status',{credentials:'same-origin'})
      .then(function(r){
        if(r.status===401){location.replace('/login');return null}
        if(r.status===403){showToast('仅主账号可查看');return null}
        return r.json();
      })
      .then(function(j){if(j&&j.ok)renderStatus(j)})
      .catch(function(){showToast('读取诊断状态失败')})
      .finally(function(){if(btn){btn.disabled=false;btn.classList.remove('is-spin')}});
  }

  function runProbe(singleId){
    var btn=document.getElementById('btnProbeAll');
    var sum=document.getElementById('probeSummary');
    if(!singleId&&btn){btn.disabled=true;btn.textContent='检测中…'}
    if(sum&&!singleId){sum.className='pill';sum.textContent='探测中…'}
    return fetch('/api/admin/probe',{
      method:'POST',credentials:'same-origin',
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
          sum.textContent=okN+'/'+vals.length+' 正常'+(warnN?' · '+warnN+' 限流':'')+(errN?' · '+errN+' 异常':'');
        }
      })
      .catch(function(){showToast('探测请求中断')})
      .finally(function(){if(!singleId&&btn){btn.disabled=false;btn.textContent='检测全部'}});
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

  document.getElementById('btnTheme').addEventListener('click',function(){
    var next=document.documentElement.dataset.theme==='dark'?'light':'dark';
    document.documentElement.dataset.theme=next;
    try{localStorage.setItem('wealth_dashboard_v2_theme',next)}catch(e){}
  });
  document.getElementById('btnRefresh').addEventListener('click',function(){loadStatus().then(function(){showToast('状态已刷新')})});
  document.getElementById('btnProbeAll').addEventListener('click',function(){runProbe('')});
  document.getElementById('btnClearQuotes').addEventListener('click',function(){clearCache({prefix:'quote:'},'已清理行情缓存')});
  document.getElementById('btnClearAllCache').addEventListener('click',function(){
    if(!confirm('确认清空全部 D1 市场缓存？下次访问会自动重新回源。'))return;
    clearCache({all:true},'已清空全部缓存');
  });
  document.getElementById('btnClearLogs').addEventListener('click',function(){
    if(!confirm('确认清空全部前端报错日志？'))return;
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

  document.getElementById('cacheList').addEventListener('click',function(e){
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
