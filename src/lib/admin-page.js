// 主账号专属管理后台（/admin）：由 Worker 内联返回，零增重主 App 体积。
// 严格对齐主站 Apple iOS 26 视觉语言（翡翠磨砂 Hero 卡、三段视图、iOS 存储条、单标的透视器、完整 iOS 安全区）。

export function adminPageHTML(username, buildVer) {
  const userLabel = String(username || '').replace(/[<>&"']/g, '');
  const verLabel = String(buildVer || '').replace(/[<>&"']/g, '');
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
<title>管理后台 · My Portfolio</title>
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
  --chevron:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='%2386868b' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");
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
  --chevron:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='%238e8e93' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");
}
*{box-sizing:border-box;margin:0;padding:0;-webkit-tap-highlight-color:transparent}
body{
  min-height:100dvh;background:var(--bg);color:var(--fg);
  font:14px/1.5 var(--font-text);-webkit-text-size-adjust:100%;
  padding-bottom:calc(40px + env(safe-area-inset-bottom, 0px));
}
@media (min-resolution:2dppx){body{-webkit-font-smoothing:antialiased}}

/* Strict Hidden Guard */
.btn[hidden],.view-pane[hidden],.acc-create-box[hidden],.acc-detail-box[hidden],.inspect-result[hidden],#logsPane[hidden],#eventsPane[hidden]{display:none}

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
.tb-center{display:flex;align-items:center;justify-content:center;gap:7px;min-width:0}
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
.tb-ver{font-size:12px;font-weight:600;color:var(--accent);background:var(--accent-soft);padding:2px 8px;border-radius:999px;font-variant-numeric:tabular-nums}
.tb-clock{font-size:12px;color:var(--muted);font-variant-numeric:tabular-nums;white-space:nowrap}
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
.icon-btn.is-spin svg,.retest-btn.is-spin svg{animation:spin .7s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
.tb-mobile-back,.tb-mobile-ver,.hero-copy-mob{display:none}

/* Main Container */
.wrap{max-width:1160px;margin:18px auto 0;padding:0 24px;display:flex;flex-direction:column;gap:16px}

/* KPI Bento Row */
.kpi-grid{display:grid;grid-template-columns:1.25fr 1fr 1fr 1fr;gap:14px}
.card{
  background:var(--card);border-radius:22px;border:.5px solid var(--rule);
  box-shadow:var(--shadow);padding:20px 22px;
}
.kpi{padding:18px 20px;display:flex;flex-direction:column;justify-content:space-between;gap:10px;min-height:114px}
.kpi-hero{background:var(--hero-bg);border-color:var(--hero-border)}
.kpi-top{display:flex;align-items:center;justify-content:space-between;gap:8px}
.kpi-top-right{display:inline-flex;align-items:center;gap:8px}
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
.hero-copy-mob{
  border:0;border-radius:999px;background:var(--card);color:var(--fg2);
  font:inherit;font-size:11px;font-weight:600;padding:3px 9px;cursor:pointer;
  border:.5px solid var(--rule);
}

/* Primary 3-Tab Segmented Nav */
.nav-row{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.main-seg{
  display:inline-flex;padding:4px;border-radius:999px;background:var(--card);
  border:.5px solid var(--rule);box-shadow:var(--shadow);gap:2px;
}
.main-seg button{
  border:0;background:transparent;color:var(--fg2);font:inherit;font-size:13px;font-weight:600;
  padding:7px 18px;border-radius:999px;cursor:pointer;white-space:nowrap;transition:background-color .16s ease,color .16s ease;
}
.main-seg button.active{background:var(--accent);color:#fff}
[data-theme="dark"] .main-seg button.active{color:#031a0d}
.view-pane{display:flex;flex-direction:column;gap:16px}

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
.sec-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:14px;flex-wrap:wrap}
.sec-title{display:flex;align-items:center;gap:8px;min-width:0;flex-wrap:wrap}
.sec-title h2{font-size:16px;font-weight:700;letter-spacing:-.015em;white-space:nowrap}
.sec-actions{display:flex;align-items:center;gap:8px;flex-shrink:0;flex-wrap:wrap}

/* Compact 2-Tier Self-Test Rows */
.st-list{border-radius:15px;border:.5px solid var(--rule);overflow:hidden;background:var(--card)}
.st-row{
  position:relative;display:flex;flex-direction:column;gap:5px;
  padding:12px 14px;font-variant-numeric:tabular-nums;
}
.st-row+.st-row::before{content:"";position:absolute;top:0;left:14px;right:14px;height:.5px;background:var(--rule)}
.st-line1,.st-line2{display:flex;align-items:center;justify-content:space-between;gap:10px}
.st-id{display:flex;align-items:center;gap:7px;min-width:0}
.st-name{font-size:13px;font-weight:600;color:var(--fg);white-space:nowrap}
.st-path{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.st-sample{font-size:13px;font-weight:600;color:var(--fg);min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.st-meta{font-size:12px;color:var(--muted);white-space:nowrap;flex-shrink:0}

/* Single-Symbol Live Inspector */
.inspect-form{display:flex;align-items:center;gap:8px;margin-bottom:10px}
.inspect-input{
  flex:1;min-width:0;min-height:38px;padding:0 14px;border-radius:999px;
  border:.5px solid var(--rule);background:var(--soft);color:var(--fg);
  font:inherit;font-size:14px;font-weight:600;text-transform:uppercase;outline:none;
}
.inspect-input:focus{border-color:var(--accent);background:var(--card)}
.inspect-input::placeholder{text-transform:none;font-weight:400;color:var(--muted)}
.inspect-chips{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.chip-btn{
  border:0;border-radius:999px;background:var(--soft);color:var(--fg2);
  font:inherit;font-size:12px;font-weight:600;padding:4px 10px;cursor:pointer;
}
.inspect-result{
  margin-top:12px;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;
}
.ir-tile{background:var(--soft);border-radius:14px;padding:12px 14px;display:flex;flex-direction:column;gap:4px;font-variant-numeric:tabular-nums}
.ir-k{font-size:12px;color:var(--fg2);display:flex;align-items:center;justify-content:space-between;gap:6px}
.ir-v{font-size:17px;font-weight:700;color:var(--fg);letter-spacing:-.01em}
.ir-s{font-size:12px;color:var(--muted);line-height:1.4;word-break:break-all}
.ir-up{color:var(--ok)}
.ir-dn{color:var(--danger)}

/* Upstream API Probes */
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
.etf-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.etf-card{
  background:var(--soft);border-radius:16px;padding:14px 16px;
  display:flex;flex-direction:column;gap:8px;border:.5px solid var(--rule);
}
.etf-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
.etf-head-right{display:inline-flex;align-items:center;gap:6px}
.etf-id{display:inline-flex;align-items:center;gap:7px;font-size:15px;font-weight:700;letter-spacing:-.01em}
.etf-dot{width:8px;height:8px;border-radius:50%;flex-shrink:0}
.etf-dot.QQQM{background:var(--qqqm)}
.etf-dot.VGT{background:var(--vgt)}
.etf-dot.SMH{background:var(--smh)}
.etf-meta{font-size:12px;color:var(--fg2);line-height:1.5;font-variant-numeric:tabular-nums}
.etf-chips{display:flex;flex-wrap:wrap;gap:5px;padding-top:2px}
.etf-chip{font-size:11px;font-weight:600;color:var(--fg2);background:var(--card);border:.5px solid var(--rule);border-radius:7px;padding:2px 7px;font-variant-numeric:tabular-nums}

/* iOS Storage Breakdown Bar */
.storage-bar{
  height:12px;border-radius:999px;background:var(--soft);overflow:hidden;
  display:flex;gap:2px;margin-bottom:12px;
}
.storage-bar i{display:block;height:100%;border-radius:999px;min-width:4px}
.st-c-cache{background:var(--qqqm)}
.st-c-data{background:var(--accent)}
.st-c-snap{background:var(--vgt)}
.st-c-evt{background:var(--smh)}
.st-c-log{background:var(--danger)}
.storage-legend{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px;margin-bottom:14px}
.sl-item{background:var(--soft);border-radius:12px;padding:10px 12px;display:flex;flex-direction:column;gap:3px;font-variant-numeric:tabular-nums}
.sl-name{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--fg2)}
.sl-name i{width:8px;height:8px;border-radius:50%;display:inline-block}
.sl-val{font-size:14px;font-weight:700;color:var(--fg)}
.sl-cnt{font-size:11px;color:var(--muted)}
.cache-strip{
  display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;
  padding:10px 14px;border-radius:14px;background:var(--soft);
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
.cache-list,.acc-list{margin-top:10px;border-radius:14px;border:.5px solid var(--rule);overflow:hidden;background:var(--card)}
.acc-list{margin-top:0}
.cache-row{
  position:relative;display:flex;align-items:center;justify-content:space-between;gap:12px;
  padding:11px 14px;font-size:13px;font-variant-numeric:tabular-nums;
}
.cache-row+.cache-row::before,.acc-wrap+.acc-wrap::before{content:"";position:absolute;top:0;left:14px;right:14px;height:.5px;background:var(--rule)}
.cr-main{min-width:0;display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.cr-key{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;font-weight:600;color:var(--fg);word-break:break-all}
.cr-meta{font-size:12px;color:var(--muted);white-space:nowrap}

/* Accounts & Inline Snapshots */
.acc-wrap{position:relative;padding:12px 14px;display:flex;flex-direction:column;gap:10px}
.acc-row{display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:13px;font-variant-numeric:tabular-nums}
.acc-left{display:flex;align-items:center;gap:12px;min-width:0}
.acc-av{
  width:34px;height:34px;border-radius:50%;background:var(--accent-soft);color:var(--accent);
  font-size:14px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;
}
.acc-info{min-width:0;display:flex;flex-direction:column;gap:2px}
.acc-name{display:flex;align-items:center;gap:6px;font-size:14px;font-weight:600;flex-wrap:wrap}
.acc-remark{font-size:12px;font-weight:500;color:var(--fg2)}
.acc-meta{font-size:12px;color:var(--muted)}
.acc-acts{display:flex;align-items:center;gap:6px;flex-shrink:0;flex-wrap:wrap}
.acc-detail-box{
  border-radius:14px;background:var(--soft);padding:12px;display:flex;flex-direction:column;gap:10px;
}
.ad-remark-row{
  display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;
  padding:8px 11px;border-radius:11px;background:var(--card);border:.5px solid var(--rule);font-size:12px;
}
.ad-remark-left{display:flex;align-items:center;gap:8px;min-width:0}
.ad-remark-left span{color:var(--muted)}
.ad-remark-left strong{color:var(--fg);font-weight:600}
.ad-bento{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
.ad-tile{background:var(--card);border:.5px solid var(--rule);border-radius:11px;padding:9px 11px;display:flex;flex-direction:column;gap:2px;font-variant-numeric:tabular-nums}
.ad-tile span{font-size:11px;color:var(--muted)}
.ad-tile strong{font-size:13px;font-weight:600;color:var(--fg);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ad-lifeline{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.ad-lifeline .btn{width:100%}
.ad-lifeline .btn-soft{background:var(--card);border:.5px solid var(--rule)}
.ad-lifeline .btn-danger{border:.5px solid rgba(255,59,48,.18)}
.ad-sec-title{font-size:12px;font-weight:600;color:var(--fg2);margin-top:2px;display:flex;align-items:center;justify-content:space-between}
.ad-list{border-radius:11px;background:var(--card);border:.5px solid var(--rule);overflow:hidden}
.snap-item{
  position:relative;display:flex;align-items:center;justify-content:space-between;gap:10px;
  font-size:12px;color:var(--fg2);padding:8px 11px;font-variant-numeric:tabular-nums;
}
.snap-item+.snap-item::before{content:"";position:absolute;top:0;left:11px;right:11px;height:.5px;background:var(--rule)}
.snap-info{min-width:0;display:flex;flex-direction:column;gap:2px}
.snap-item strong{color:var(--fg);font-weight:600}
.snap-right{display:flex;align-items:center;gap:8px;flex-shrink:0}
.ad-empty{padding:10px 12px;font-size:12px;color:var(--muted);text-align:center}
.acc-create-box{
  margin-bottom:14px;padding:14px;border-radius:16px;background:var(--soft);
  border:.5px solid var(--rule);display:flex;flex-direction:column;gap:10px;
}
.acc-form-group{background:var(--card);border-radius:13px;border:.5px solid var(--rule);overflow:hidden}
.acc-form-row{
  position:relative;display:flex;align-items:center;gap:10px;min-height:46px;padding:4px 12px 4px 14px;
}
.acc-form-row+.acc-form-row::before{content:"";position:absolute;top:0;left:14px;right:0;height:.5px;background:var(--rule)}
.acc-form-row label{width:64px;font-size:13px;font-weight:500;color:var(--fg);flex-shrink:0}
.acc-form-row input{
  flex:1;min-width:0;min-height:38px;border:0;background:transparent;color:var(--fg);font:inherit;font-size:14px;outline:none;
}
.acc-form-row input::placeholder{color:var(--muted);opacity:.72}
.acc-form-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.acc-form-msg{font-size:12px;color:var(--danger);min-height:16px}
.acc-form-btns{display:flex;align-items:center;gap:8px;margin-left:auto}
.acc-reset-box{display:flex;align-items:center;gap:6px;flex-wrap:wrap;width:100%}
.acc-reset-input{
  min-height:32px;width:160px;padding:0 10px;border-radius:9px;border:.5px solid var(--rule);
  background:var(--soft);color:var(--fg);font:inherit;font-size:13px;outline:none;
}
.acc-reset-input:focus{border-color:var(--accent);background:var(--card)}
.eye-btn{
  width:28px;height:28px;border:0;border-radius:999px;background:transparent;color:var(--muted);
  display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex-shrink:0;
}
.eye-btn svg{width:16px;height:16px;stroke:currentColor;fill:none;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}

/* Apple-Styled Filters & Console Lists */
.seg{display:inline-flex;padding:3px;border-radius:999px;background:var(--soft);gap:2px}
.seg button{
  border:0;background:transparent;color:var(--fg2);font:inherit;font-size:13px;font-weight:600;
  padding:5px 14px;border-radius:999px;cursor:pointer;white-space:nowrap;
}
.seg button.active{background:var(--card);color:var(--fg);box-shadow:0 1px 4px rgba(15,23,42,.08)}
.filter-bar{display:flex;align-items:center;gap:8px;margin-bottom:12px}
.f-input,.f-select{
  min-height:36px;padding:0 12px;border-radius:11px;border:.5px solid var(--rule);
  background-color:var(--soft);color:var(--fg);font:inherit;font-size:13px;outline:none;
}
.f-select{
  appearance:none;-webkit-appearance:none;padding-right:30px;cursor:pointer;
  background-image:var(--chevron);background-repeat:no-repeat;background-position:right 10px center;background-size:14px 14px;
}
.f-input{flex:1;min-width:0}
.f-input:focus,.f-select:focus{border-color:var(--accent);background-color:var(--card)}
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
.lr-body{padding:0 14px 12px;display:flex;flex-direction:column;gap:6px}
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

@media (max-width:960px){
  .kpi-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
  .probe-grid,.etf-grid,.inspect-result{grid-template-columns:1fr}
  .storage-legend{grid-template-columns:repeat(3,minmax(0,1fr))}
}

@media (max-width:640px){
  .topbar-inner{padding:8px 14px 10px;gap:8px}
  .tb-desktop-brand,.tb-desktop-back,.tb-who,.tb-clock,.tb-desktop-ver,.tb-copy-desk{display:none}
  .tb-mobile-back,.tb-mobile-ver,.hero-copy-mob{display:inline-flex}
  .wrap{padding:0 14px;margin-top:12px;gap:12px}
  .card{padding:15px 14px;border-radius:20px}
  .kpi-grid{grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
  .kpi-hero{grid-column:1 / -1;min-height:auto;padding:15px 16px;gap:6px}
  .kpi:not(.kpi-hero){min-height:auto;padding:12px 11px;gap:4px;border-radius:16px}
  .kpi:not(.kpi-hero) .kpi-label{font-size:12px}
  .kpi:not(.kpi-hero) .kpi-val{font-size:19px}
  .kpi:not(.kpi-hero) .kpi-sub{display:none}
  .kpi-hero .kpi-val{font-size:22px}
  .main-seg{width:100%}
  .main-seg button{flex:1;padding:7px 8px;font-size:13px}
  .sec-head{margin-bottom:10px}
  .sec-title h2{font-size:15px}
  .pg-card{padding:10px}
  .probe-row,.st-row{padding:10px 12px}
  .pr-sample{font-size:12px}
  .pr-lat{font-size:11px}
  /* 5-item storage grid: market_cache spans full row, 4 others form crisp 2x2 */
  .storage-legend{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
  .sl-item.is-primary{grid-column:1 / -1;flex-direction:row;align-items:center;justify-content:space-between;padding:11px 13px}
  .storage-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));width:100%;gap:7px}
  .storage-actions .btn{width:100%}
  .acc-row{flex-direction:column;align-items:flex-start;gap:10px}
  .acc-acts{width:100%}
  .acc-acts .btn{flex:1;min-width:68px}
  .ad-bento{grid-template-columns:repeat(2,minmax(0,1fr))}
  .ad-tile strong{font-size:12.5px;white-space:normal;line-height:1.35}
  .ad-lifeline{grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
  .ad-lifeline .btn{padding:0 6px;font-size:12px}
  .acc-form-foot{flex-direction:column;align-items:stretch;gap:8px}
  .acc-form-msg:empty{display:none}
  .acc-form-btns{width:100%;margin-left:0;display:grid;grid-template-columns:1fr 1fr;gap:8px}
  .acc-form-btns .btn{width:100%;min-height:36px}
  .cache-row{flex-direction:column;align-items:flex-start;gap:6px}
  .cache-row .btn-sm{align-self:flex-end}
  .filter-bar-2col{display:grid;grid-template-columns:1fr 1fr;gap:8px}
  .filter-bar-2col .f-select{width:100%}
  .f-input,.f-select,.inspect-input,.acc-form-row input,.acc-reset-input{font-size:16px}
  .acc-reset-input{flex:1;width:auto}
}
@media (hover:hover) and (pointer:fine){
  .back-btn:hover,.icon-btn:hover,.btn:hover,.retest-btn:hover,.more-btn:hover,.chip-btn:hover{opacity:.86}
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
      ${verLabel ? `<span class="tb-ver tb-desktop-ver" id="buildVerDesk">${verLabel}</span>` : ''}
      <span class="tb-clock" id="serverClock">—</span>
      <a class="back-btn tb-mobile-back" href="/"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>仪表盘</a>
    </div>
    <div class="tb-center">
      <span class="tb-title">管理后台</span>
      ${verLabel ? `<span class="tb-ver tb-mobile-ver">${verLabel}</span>` : ''}
      ${userLabel ? `<span class="tb-who">${userLabel}</span>` : ''}
    </div>
    <div class="tb-right">
      <a class="back-btn tb-desktop-back" href="/"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>返回仪表盘</a>
      <button type="button" class="btn btn-soft btn-sm tb-copy-desk" id="btnCopyReportTop">复制报告</button>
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
      <div class="kpi-top">
        <span class="kpi-label">系统与数据库</span>
        <span class="kpi-top-right">
          <button type="button" class="hero-copy-mob" id="btnCopyReportMob">复制报告</button>
          <span class="dot" id="kpiDbDot"></span>
        </span>
      </div>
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

  <div class="nav-row">
    <div class="main-seg" role="tablist" aria-label="后台视图">
      <button type="button" class="active" data-view="health" role="tab" aria-selected="true">健康监控</button>
      <button type="button" data-view="storage" role="tab" aria-selected="false">存储与账号</button>
      <button type="button" data-view="logs" role="tab" aria-selected="false">日志与活动</button>
    </div>
  </div>

  <!-- View 1: 健康监控（业务接口自检 + 单标的透视调试器 + 上游 API 探针） -->
  <div class="view-pane" id="view-health">
    <section class="card">
      <div class="sec-head">
        <div class="sec-title">
          <h2>业务接口自检</h2>
          <span class="pill" id="selfTestSummary">未运行</span>
        </div>
        <div class="sec-actions">
          <button type="button" class="btn btn-pri" id="btnSelfTest">运行自检</button>
        </div>
      </div>
      <div class="st-list" id="selfTestList"></div>
    </section>

    <section class="card">
      <div class="sec-head">
        <div class="sec-title">
          <h2>单标的实时透视</h2>
          <span class="pill" id="inspectMeta">输入代码排查</span>
        </div>
      </div>
      <form class="inspect-form" id="inspectForm" onsubmit="return false">
        <input type="text" class="inspect-input" id="inspectInput" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="search" placeholder="输入美股或加密代码（如 NVDA / BTC / HYPE）">
        <button type="submit" class="btn btn-pri" id="btnInspect">透视</button>
      </form>
      <div class="inspect-chips">
        <button type="button" class="chip-btn" data-inspect-sym="QQQM">QQQM</button>
        <button type="button" class="chip-btn" data-inspect-sym="NVDA">NVDA</button>
        <button type="button" class="chip-btn" data-inspect-sym="AAPL">AAPL</button>
        <button type="button" class="chip-btn" data-inspect-sym="BTC">BTC</button>
        <button type="button" class="chip-btn" data-inspect-sym="HYPE">HYPE</button>
      </div>
      <div class="inspect-result" id="inspectResult" hidden></div>
    </section>

    <section class="card">
      <div class="sec-head">
        <div class="sec-title">
          <h2>上游 API 探针</h2>
          <span class="pill" id="probeSummary">未检测</span>
        </div>
        <div class="sec-actions">
          <button type="button" class="btn btn-soft" id="btnProbeAll">检测全部 11 源</button>
        </div>
      </div>
      <div class="probe-grid" id="probeGrid"></div>
    </section>
  </div>

  <!-- View 2: 存储与账号（账号与会话管控 + ETF 成分股一键刷新 + D1 存储与全库备份） -->
  <div class="view-pane" id="view-storage" hidden>
    <section class="card">
      <div class="sec-head">
        <div class="sec-title">
          <h2>账号与会话管控</h2>
          <span class="pill" id="accCountPill">0 人</span>
        </div>
        <div class="sec-actions">
          <button type="button" class="btn btn-pri btn-sm" id="btnToggleCreateAcc">＋ 新增账号</button>
        </div>
      </div>
      <form class="acc-create-box" id="accCreateForm" hidden onsubmit="return false">
        <div class="acc-form-group">
          <div class="acc-form-row">
            <label for="newAccUser">用户名</label>
            <input id="newAccUser" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="next" placeholder="英文小写 3-32 位">
          </div>
          <div class="acc-form-row">
            <label for="newAccName">备注</label>
            <input id="newAccName" type="text" autocomplete="off" enterkeyhint="next" maxlength="24" placeholder="可选，如 家人 / 演示号">
          </div>
          <div class="acc-form-row">
            <label for="newAccPass">初始密码</label>
            <input id="newAccPass" type="password" autocomplete="new-password" enterkeyhint="done" placeholder="至少 6 位">
            <button type="button" class="eye-btn" id="newAccEye" aria-label="显示密码"><svg viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg></button>
          </div>
        </div>
        <div class="acc-form-foot">
          <span class="acc-form-msg" id="newAccMsg"></span>
          <div class="acc-form-btns">
            <button type="button" class="btn btn-soft btn-sm" id="btnCancelCreateAcc">取消</button>
            <button type="submit" class="btn btn-pri btn-sm" id="btnSubmitCreateAcc">创建账号</button>
          </div>
        </div>
      </form>
      <div class="acc-list" id="accList"></div>
    </section>

    <section class="card">
      <div class="sec-head">
        <div class="sec-title">
          <h2>ETF 成分股同步</h2>
          <span class="pill" id="etfFreshPill">—</span>
        </div>
        <div class="sec-actions">
          <button type="button" class="btn btn-soft btn-sm" id="btnRefreshAllEtf">立即刷新全部</button>
        </div>
      </div>
      <div class="etf-grid" id="holdingsGrid"></div>
    </section>

    <section class="card">
      <div class="sec-head">
        <div class="sec-title">
          <h2>D1 存储与缓存</h2>
          <span class="pill" id="storageTotalPill">0 KB</span>
        </div>
        <div class="sec-actions storage-actions">
          <button type="button" class="btn btn-pri btn-sm" id="btnExportAll">导出全库备份</button>
          <button type="button" class="btn btn-soft btn-sm" id="btnClearStale">清 7 天旧缓存</button>
          <button type="button" class="btn btn-soft btn-sm" id="btnClearQuotes">清行情缓存</button>
          <button type="button" class="btn btn-danger btn-sm" id="btnClearAllCache">清空缓存</button>
        </div>
      </div>
      <div class="storage-bar" id="storageBar"></div>
      <div class="storage-legend" id="storageLegend"></div>
      <div class="cache-strip">
        <div class="cache-cats" id="cacheCats"></div>
      </div>
      <details class="cache-details" id="cacheDetails">
        <summary id="cacheSummaryLabel">查看最近缓存明细</summary>
        <div class="cache-list" id="cacheList"></div>
      </details>
    </section>
  </div>

  <!-- View 3: 日志与活动（报错筛选 + 全站活动默认前 10 条折叠） -->
  <div class="view-pane" id="view-logs" hidden>
    <section class="card">
      <div class="sec-head">
        <div class="sec-title">
          <div class="seg" role="tablist">
            <button type="button" class="active" data-subtab="logs" role="tab" aria-selected="true" id="tabLogsBtn">报错日志</button>
            <button type="button" data-subtab="events" role="tab" aria-selected="false" id="tabEventsBtn">全站活动</button>
          </div>
        </div>
        <div class="sec-actions">
          <button type="button" class="btn btn-soft btn-sm" id="btnCopyReportLogs">复制报告</button>
          <button type="button" class="btn btn-danger btn-sm" id="btnClearLogs">清空日志</button>
        </div>
      </div>
      <div id="logsPane">
        <div class="filter-bar">
          <input type="search" class="f-input" id="logSearch" placeholder="按关键词筛选报错…" autocomplete="off">
          <select class="f-select" id="logVerFilter" aria-label="按版本筛选"><option value="">全部版本</option></select>
        </div>
        <div id="logsListHost"></div>
      </div>
      <div id="eventsPane" hidden>
        <div class="filter-bar filter-bar-2col">
          <select class="f-select" id="evUserFilter" aria-label="按账号筛选"><option value="">全部账号</option></select>
          <select class="f-select" id="evKindFilter" aria-label="按类型筛选"><option value="">全部类型</option><option value="login">登录</option><option value="sync">同步</option><option value="admin">管理</option><option value="data">数据</option></select>
        </div>
        <div id="eventsListHost"></div>
      </div>
    </section>
  </div>
</main>

<div class="toast" id="toast"></div>

<script>
(function(){
  var SELFTEST_CATALOG=[
    {id:'api-price',endpoint:'/api/price',name:'核心标的日线'},
    {id:'api-quotes',endpoint:'/api/quotes',name:'批量行情（股+币）'},
    {id:'api-holdings',endpoint:'/api/holdings',name:'ETF 成分股 Top 25'},
    {id:'api-fx',endpoint:'/api/fx',name:'USD/CNY 汇率'},
    {id:'api-marketcap',endpoint:'/api/marketcap',name:'公司市值查询'}
  ];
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

  var lastStatus=null;
  var selfTestState={};
  var probeState={};
  var allLogs=[];
  var allEvents=[];
  var showAllLogs=false;
  var showAllEvents=false;
  var toastTimer=null;

  function esc(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')}
  function showToast(msg){
    var el=document.getElementById('toast');if(!el)return;
    el.textContent=msg;el.classList.add('show');
    clearTimeout(toastTimer);toastTimer=setTimeout(function(){el.classList.remove('show')},2400);
  }
  function downloadJson(name,obj){
    try{
      var blob=new Blob([JSON.stringify(obj,null,2)],{type:'application/json'});
      var url=URL.createObjectURL(blob);
      var a=document.createElement('a');a.href=url;a.download=name;
      document.body.appendChild(a);a.click();
      setTimeout(function(){URL.revokeObjectURL(url);a.remove()},1500);
    }catch(e){}
  }
  function fmtTime(ts){
    if(!ts)return '—';
    try{return new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(ts))}
    catch(e){return new Date(ts).toLocaleString('zh-CN')}
  }
  function fmtClock(ts){
    if(!ts)return '—';
    try{return '北京 '+new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(new Date(ts))}
    catch(e){return '—'}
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
    n=Number(n)||0;
    if(n<1024)return n+' B';
    if(n<1048576)return (n/1024).toFixed(1)+' KB';
    return (n/1048576).toFixed(2)+' MB';
  }

  function renderSelfTest(){
    var host=document.getElementById('selfTestList');
    host.innerHTML=SELFTEST_CATALOG.map(function(item){
      var st=selfTestState[item.id];
      var dotCls=!st?'':st.status==='ok'?'ok':st.status==='degraded'?'warn':'err';
      var badge=!st?'<span class="pill">待检测</span>'
        :('<span class="pill '+(st.status==='ok'?'ok':st.status==='degraded'?'warn':'err')+'">'+esc(st.layer||'—')+'</span>');
      var line2='';
      if(!st){
        line2='<div class="st-line2"><span class="st-meta">点击「运行自检」验证端到端返回与兜底命中层</span></div>';
      }else{
        var metaParts=[st.source&&st.source!=='—'?st.source:'',st.httpStatus&&st.httpStatus!==200?('HTTP '+st.httpStatus):'',(st.latencyMs||0)+'ms'].filter(Boolean);
        line2='<div class="st-line2"><span class="st-sample">'+esc(st.sample||st.detail||'—')+'</span><span class="st-meta">'+esc(metaParts.join(' · '))+'</span></div>';
      }
      return '<div class="st-row"><div class="st-line1"><span class="st-id"><span class="dot '+dotCls+'"></span><span class="st-name">'+esc(item.name)+'</span><span class="st-path">'+esc(item.endpoint)+'</span></span>'+badge+'</div>'+line2+'</div>';
    }).join('');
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
          statHtml='<div class="pr-stat">'+(st.sample?'<span class="pr-sample">'+esc(st.sample)+'</span>':'')+'<span class="pr-lat">'+esc(latStr||'—')+'</span></div>';
        }
        return '<div class="probe-row"><div class="pr-left"><div class="pr-top"><span class="dot '+dotCls+'"></span><span class="pr-name">'+esc(item.name)+'</span><span class="pr-role">'+esc(item.role)+'</span></div>'
          +(showNote?'<div class="pr-note'+noteCls+'">'+esc(st.detail||'')+'</div>':'')+'</div>'
          +'<div class="pr-right">'+statHtml+'<button type="button" class="retest-btn" data-probe-one="'+esc(item.id)+'" aria-label="检测 '+esc(item.name)+'" title="单独检测">'+RETRY_SVG+'</button></div></div>';
      }).join('');
      html+='<div class="pg-card"><div class="pg-head"><span>'+esc(g)+'</span><span>'+esc(headRight)+'</span></div><div class="pg-list">'+rows+'</div></div>';
    });
    grid.innerHTML=html;
  }

  function renderLogs(){
    var host=document.getElementById('logsListHost');
    var q=(document.getElementById('logSearch')&&document.getElementById('logSearch').value||'').trim().toLowerCase();
    var ver=(document.getElementById('logVerFilter')&&document.getElementById('logVerFilter').value)||'';
    var filtered=allLogs.filter(function(l){
      if(ver&&l.version!==ver)return false;
      if(q){
        var hay=(String(l.message||'')+' '+String(l.detail||'')+' '+String(l.version||'')).toLowerCase();
        if(hay.indexOf(q)<0)return false;
      }
      return true;
    });
    if(!filtered.length){
      host.innerHTML='<div class="empty">'+(allLogs.length?'没有匹配的报错日志':'运行平稳，暂无前端报错')+'</div>';
      return;
    }
    var visible=showAllLogs?filtered:filtered.slice(0,6);
    var rows=visible.map(function(l){
      return '<details class="log-row"><summary><span class="lr-msg">'+esc(l.message)+'</span>'
        +'<span class="lr-right">'+(l.version?'<span class="pill">'+esc(l.version)+'</span>':'')+'<span>'+esc(fmtTime(l.ts))+'</span></span></summary>'
        +'<div class="lr-body">'+(l.detail?'<div class="lr-stack">'+esc(l.detail)+'</div>':'')+(l.ua?'<div class="lr-ua">'+esc(l.ua)+'</div>':'')+'</div></details>';
    }).join('');
    var moreBtn=(!showAllLogs&&filtered.length>6)
      ?'<button type="button" class="more-btn" id="btnMoreLogs">展开其余 '+(filtered.length-6)+' 条日志</button>'
      :(showAllLogs&&filtered.length>6?'<button type="button" class="more-btn" id="btnMoreLogs">收起日志</button>':'');
    host.innerHTML='<div class="log-group">'+rows+'</div>'+moreBtn;
    var mb=document.getElementById('btnMoreLogs');
    if(mb)mb.addEventListener('click',function(){showAllLogs=!showAllLogs;renderLogs()});
  }

  function renderEvents(){
    var host=document.getElementById('eventsListHost');
    if(!host)return;
    var u=(document.getElementById('evUserFilter')&&document.getElementById('evUserFilter').value)||'';
    var k=(document.getElementById('evKindFilter')&&document.getElementById('evKindFilter').value)||'';
    var filtered=allEvents.filter(function(ev){
      if(u&&ev.username!==u)return false;
      if(k&&ev.kind!==k)return false;
      return true;
    });
    if(!filtered.length){
      host.innerHTML='<div class="empty">'+(allEvents.length?'没有匹配的活动记录':'暂无活动记录')+'</div>';
      return;
    }
    var visible=showAllEvents?filtered:filtered.slice(0,10);
    var kindName={login:'登录',sync:'同步',admin:'管理',data:'数据'};
    var rows=visible.map(function(ev){
      var label=kindName[ev.kind]||ev.kind||'记录';
      return '<div class="ev-row"><div class="ev-left"><span class="pill">'+esc(label)+'</span><span class="ev-text"><strong>'+esc(ev.username)+'</strong> · '+esc(ev.detail||'—')+'</span></div><span class="ev-time">'+esc(fmtTime(ev.ts))+'</span></div>';
    }).join('');
    var moreBtn=(!showAllEvents&&filtered.length>10)
      ?'<button type="button" class="more-btn" id="btnMoreEvents">展开其余 '+(filtered.length-10)+' 条活动</button>'
      :(showAllEvents&&filtered.length>10?'<button type="button" class="more-btn" id="btnMoreEvents">收起活动</button>':'');
    host.innerHTML='<div class="log-group">'+rows+'</div>'+moreBtn;
    var mb=document.getElementById('btnMoreEvents');
    if(mb)mb.addEventListener('click',function(){showAllEvents=!showAllEvents;renderEvents()});
  }

  function renderStorage(d){
    var st=d.storage||{};
    var c=d.counts||{};
    var total=Math.max(0,Number(st.totalBytes)||0);
    document.getElementById('storageTotalPill').textContent=fmtBytes(total)+' · '+(c.marketCache||0)+' 键';
    var staleN=Number(st.staleCacheCount)||0;
    var staleBtn=document.getElementById('btnClearStale');
    if(staleBtn)staleBtn.textContent=staleN?('清 7 天旧缓存 ('+staleN+')'):'清 7 天旧缓存';

    var segs=[
      {key:'marketCache',label:'市场缓存',bytes:Number(st.marketCache)||0,cnt:c.marketCache||0,cls:'st-c-cache',primary:true},
      {key:'data',label:'账本数据',bytes:Number(st.data)||0,cnt:c.data||0,cls:'st-c-data'},
      {key:'snapshots',label:'云端快照',bytes:Number(st.snapshots)||0,cnt:c.snapshots||0,cls:'st-c-snap'},
      {key:'events',label:'活动记录',bytes:Number(st.events)||0,cnt:c.events||0,cls:'st-c-evt'},
      {key:'logs',label:'报错日志',bytes:Number(st.logs)||0,cnt:c.logs||0,cls:'st-c-log'}
    ];
    var bar=document.getElementById('storageBar');
    bar.innerHTML=total>0
      ?segs.filter(function(s){return s.bytes>0}).map(function(s){
        var pct=Math.max(2,(s.bytes/total)*100);
        return '<i class="'+s.cls+'" style="flex:'+pct.toFixed(1)+'" title="'+s.label+' '+fmtBytes(s.bytes)+'"></i>';
      }).join('')
      :'';
    document.getElementById('storageLegend').innerHTML=segs.map(function(s){
      return '<div class="sl-item'+(s.primary?' is-primary':'')+'"><span class="sl-name"><i class="'+s.cls+'"></i>'+s.label+'</span><span class="sl-val">'+fmtBytes(s.bytes)+'</span><span class="sl-cnt">'+s.cnt+' 行</span></div>';
    }).join('');
  }

  function renderAccounts(d){
    var accs=d.accounts||[];
    document.getElementById('accCountPill').textContent=accs.length+' 人';
    var box=document.getElementById('accList');
    if(!accs.length){box.innerHTML='<div class="empty">暂无账号数据</div>';return}
    box.innerHTML=accs.map(function(a){
      var isOwner=a.role==='owner';
      var initial=String(a.username||'?').slice(0,1).toUpperCase();
      var remark=(a.name&&a.name!==a.username)?('<span class="acc-remark">· '+esc(a.name)+'</span>'):'';
      var badges=(isOwner?'<span class="pill ok">主账号</span>':'<span class="pill">成员</span>')
        +(a.disabled?'<span class="pill err">已禁用</span>':'');
      var acts='<button type="button" class="btn btn-soft btn-sm" data-acc-detail="'+a.id+'" data-acc-name="'+esc(a.username)+'">详情</button>'
        +'<button type="button" class="btn btn-soft btn-sm" data-acc-reset="'+a.id+'" data-acc-name="'+esc(a.username)+'">重置密码</button>'
        +(isOwner?''
          :('<button type="button" class="btn btn-soft btn-sm" data-acc-kick="'+a.id+'" data-acc-name="'+esc(a.username)+'">强制下线</button>'
            +'<button type="button" class="btn '+(a.disabled?'btn-pri':'btn-soft')+' btn-sm" data-acc-toggle="'+a.id+'" data-acc-dis="'+(a.disabled?0:1)+'">'+(a.disabled?'启用':'禁用')+'</button>'
            +'<button type="button" class="btn btn-danger btn-sm" data-acc-del="'+a.id+'" data-acc-name="'+esc(a.username)+'">删除</button>'));
      return '<div class="acc-wrap" data-acc-row="'+a.id+'"><div class="acc-row"><div class="acc-left"><span class="acc-av">'+esc(initial)+'</span>'
        +'<div class="acc-info"><div class="acc-name">'+esc(a.username)+remark+badges+'</div>'
        +'<div class="acc-meta">'+a.keys+' 同步项 · '+a.snapshots+' 快照 · '+fmtBytes(a.bytes)+' · 最近登录 '+fmtTime(a.lastSeenAt)+'</div></div></div>'
        +'<div class="acc-acts" data-acc-acts="'+a.id+'">'+acts+'</div></div>'
        +'<div class="acc-detail-box" data-detail-box="'+a.id+'" hidden></div></div>';
    }).join('');
  }

  function loadAccountDetail(uid,box){
    if(!box)return;
    box.hidden=false;
    box.innerHTML='<div class="ad-empty">正在读取成员详情…</div>';
    fetch('/api/admin/accounts/detail?id='+encodeURIComponent(uid),{credentials:'same-origin'})
      .then(function(r){return r.json()})
      .then(function(j){
        if(!j||!j.ok){box.innerHTML='<div class="ad-empty">读取详情失败</div>';return}
        var a=j.account||{},l=j.ledger||{},snaps=j.snapshots||[],evs=j.recentEvents||[];
        var curRemark=(a.name&&a.name!==a.username)?a.name:'';
        var remarkHtml='<div class="ad-remark-row" data-remark-row="'+a.id+'"><div class="ad-remark-left"><span>备注</span><strong>'+esc(curRemark||'未设置')+'</strong></div>'
          +'<button type="button" class="btn btn-soft btn-sm" data-edit-remark="'+a.id+'" data-cur-remark="'+esc(curRemark)+'">编辑备注</button></div>';
        var bentoHtml='<div class="ad-bento">'
          +'<div class="ad-tile"><span>注册时间</span><strong>'+esc(fmtTime(a.createdAt))+'</strong></div>'
          +'<div class="ad-tile"><span>最近设备</span><strong title="'+esc(a.lastDevice||'')+'">'+esc(a.lastDevice||'暂无记录')+'</strong></div>'
          +'<div class="ad-tile"><span>会话版本</span><strong>v'+esc(a.tokenVersion||0)+'</strong></div>'
          +'<div class="ad-tile"><span>账本概况</span><strong>'+(l.trades||0)+' 交易 · '+(l.cashLog||0)+' 流水 · '+(l.watchlist||0)+' 观察</strong></div>'
          +'</div>';
        var lifeHtml='<div class="ad-lifeline">'
          +'<button type="button" class="btn btn-soft btn-sm" data-acc-export="'+a.id+'" data-acc-name="'+esc(a.username)+'">导出备份</button>'
          +'<button type="button" class="btn btn-soft btn-sm" data-acc-snap-now="'+a.id+'" data-acc-name="'+esc(a.username)+'">立即快照</button>'
          +'<button type="button" class="btn btn-danger btn-sm" data-acc-reset-ledger="'+a.id+'" data-acc-name="'+esc(a.username)+'" data-acc-owner="'+(a.role==='owner'?1:0)+'">重置账本</button>'
          +'</div>';
        var reasonMap={'admin-manual':'手动快照','admin-reset':'重置前快照','clear':'清空前快照'};
        var snapsBody=snaps.length
          ?snaps.map(function(s){
            var info='';
            try{var o=JSON.parse(s.summary||'{}');info=(o.trades||0)+' 交易 · $'+Math.round(Number(o.cash)||0).toLocaleString('en-US')+' 现金 · '+(o.keys||0)+' 项'}catch(e){info=s.summary||''}
            var rLabel=reasonMap[s.reason]||s.reason||'云端快照';
            return '<div class="snap-item"><div class="snap-info"><strong>'+esc(rLabel)+'</strong><span>'+esc(info)+'</span></div>'
              +'<div class="snap-right"><span>'+esc(fmtTime(s.createdAt))+'</span>'
              +'<button type="button" class="btn btn-soft btn-sm" data-snap-restore="'+s.id+'" data-snap-uid="'+a.id+'" data-acc-name="'+esc(a.username)+'">恢复</button></div></div>';
          }).join('')
          :'<div class="ad-empty">暂无云端快照</div>';
        var kindName={login:'登录',sync:'同步',admin:'管理',data:'数据'};
        var evsBody=evs.length
          ?evs.map(function(ev){
            return '<div class="snap-item"><span><span class="pill" style="margin-right:6px">'+esc(kindName[ev.kind]||ev.kind)+'</span>'+esc(ev.detail||'—')+'</span><span>'+esc(fmtTime(ev.ts))+'</span></div>';
          }).join('')
          :'<div class="ad-empty">暂无近期活动</div>';
        box.innerHTML=remarkHtml+bentoHtml+lifeHtml
          +'<div class="ad-sec-title"><span>云端快照（'+snaps.length+' 份）</span></div><div class="ad-list">'+snapsBody+'</div>'
          +'<div class="ad-sec-title"><span>最近 5 条活动</span></div><div class="ad-list">'+evsBody+'</div>';
      })
      .catch(function(){box.innerHTML='<div class="ad-empty">读取详情失败</div>'});
  }

  function renderStatus(d){
    lastStatus=d;
    var clk=document.getElementById('serverClock');
    if(clk)clk.textContent=fmtClock(d.serverTime);

    var dbOk=!!(d.db&&d.db.ok);
    var totalB=(d.storage&&d.storage.totalBytes)||0;
    document.getElementById('kpiDbDot').className='dot '+(dbOk?'ok':'err');
    document.getElementById('kpiDbVal').innerHTML=dbOk?('运行正常<small>'+(d.db.latencyMs!=null?d.db.latencyMs+'ms':'')+'</small>'):'连接异常';
    var c=d.counts||{};
    document.getElementById('kpiDbSub').textContent=dbOk
      ?('D1 '+fmtBytes(totalB)+' · 账号 '+(c.accounts||0)+' · 同步项 '+(c.data||0)+' · 快照 '+(c.snapshots||0))
      :(d.db&&d.db.error||'数据库不可用');

    var sec=d.secrets||{};
    var secItems=[{label:'AUTH',ok:!!sec.authToken},{label:'FINNHUB',ok:!!sec.finnhubApiKey},{label:'HOLDINGS',ok:!!sec.holdingsSyncToken}];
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
    var fp=document.getElementById('etfFreshPill');
    if(fp){fp.className='pill '+(freshCount===hs.length?'ok':'warn');fp.textContent=freshCount+'/'+hs.length+' 新鲜'}

    allLogs=d.errorLogs||[];
    var logCount=Number(c.logs)||allLogs.length;
    var recent7d=allLogs.filter(function(l){return (Date.now()-(Number(l.ts)||0))<7*86400000}).length;
    document.getElementById('kpiLogDot').className='dot '+(recent7d===0?(logCount===0?'ok':''):'warn');
    document.getElementById('kpiLogVal').textContent=String(logCount);
    document.getElementById('kpiLogSub').textContent=logCount===0?'近 7 天 0 报错':(recent7d===0?'近 7 天 0 新增 · 均为历史':'近 7 天新增 '+recent7d+' 条');
    document.getElementById('tabLogsBtn').textContent='报错日志'+(logCount?' ('+logCount+')':'');

    var vf=document.getElementById('logVerFilter');
    if(vf){
      var prev=vf.value;
      var vers=[];
      allLogs.forEach(function(l){if(l.version&&vers.indexOf(l.version)<0)vers.push(l.version)});
      vf.innerHTML='<option value="">全部版本</option>'+vers.map(function(v){return '<option value="'+esc(v)+'">'+esc(v)+'</option>'}).join('');
      if(vers.indexOf(prev)>=0)vf.value=prev;
    }
    renderLogs();

    document.getElementById('holdingsGrid').innerHTML=hs.map(function(h){
      var pill=h.present?(h.fresh?'<span class="pill ok">新鲜</span>':'<span class="pill warn">已过期</span>'):'<span class="pill err">缺失</span>';
      var chips=(h.top3||[]).map(function(t){return '<span class="etf-chip">'+esc(t)+'</span>'}).join('');
      return '<div class="etf-card"><div class="etf-head"><span class="etf-id"><i class="etf-dot '+esc(h.symbol)+'"></i>'+esc(h.symbol)+'</span>'
        +'<span class="etf-head-right">'+pill+'<button type="button" class="retest-btn" data-refresh-etf="'+esc(h.symbol)+'" aria-label="刷新 '+esc(h.symbol)+'" title="强制回源刷新">'+RETRY_SVG+'</button></span></div>'
        +'<div class="etf-meta">'+esc(h.count||0)+' 只成分股 · '+esc(h.source||'—')+' · 榜单 '+esc(h.asOf||'—')+' · '+esc(fmtAge(h.ageMs))+'</div>'
        +(chips?'<div class="etf-chips">'+chips+'</div>':'')+'</div>';
    }).join('');

    renderStorage(d);
    renderAccounts(d);

    var cs=d.cacheSummary||{};
    var catMap=[['holdings','成分股'],['quote','行情'],['fx','汇率'],['price','日线'],['marketcap','市值'],['other','其他']];
    document.getElementById('cacheCats').innerHTML=catMap.filter(function(p){return (cs[p[0]]||0)>0}).map(function(pair){
      return '<span class="pill">'+pair[1]+' '+cs[pair[0]]+'</span>';
    }).join('')||'<span class="pill">当前为空</span>';

    var rc=d.recentCache||[];
    document.getElementById('cacheSummaryLabel').textContent=rc.length?('查看最近 '+rc.length+' 条缓存明细'):'暂无缓存明细';
    var cl=document.getElementById('cacheList');
    if(!rc.length){cl.innerHTML='<div class="empty">D1 market_cache 当前为空</div>'}
    else{
      cl.innerHTML=rc.map(function(r){
        return '<div class="cache-row"><div class="cr-main"><span class="cr-key">'+esc(r.key)+'</span>'
          +'<span class="cr-meta">'+esc(r.source)+' · '+esc(fmtTime(r.updatedAt))+' · '+esc(fmtBytes(r.sizeBytes))+'</span></div>'
          +'<button type="button" class="btn btn-soft btn-sm" data-del-key="'+esc(r.key)+'">清除</button></div>';
      }).join('');
    }

    allEvents=d.events||[];
    document.getElementById('tabEventsBtn').textContent='全站活动'+(allEvents.length?' ('+allEvents.length+')':'');
    var euf=document.getElementById('evUserFilter');
    if(euf){
      var prevU=euf.value;
      var users=[];
      allEvents.forEach(function(ev){if(ev.username&&users.indexOf(ev.username)<0)users.push(ev.username)});
      euf.innerHTML='<option value="">全部账号</option>'+users.map(function(u){return '<option value="'+esc(u)+'">'+esc(u)+'</option>'}).join('');
      if(users.indexOf(prevU)>=0)euf.value=prevU;
    }
    renderEvents();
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
      .catch(function(){showToast('读取状态失败')})
      .finally(function(){if(btn){btn.disabled=false;btn.classList.remove('is-spin')}});
  }

  function runSelfTest(){
    var btn=document.getElementById('btnSelfTest');
    var sum=document.getElementById('selfTestSummary');
    if(btn){btn.disabled=true;btn.textContent='自检中…'}
    if(sum){sum.className='pill';sum.textContent='并发验证中…'}
    return fetch('/api/admin/selftest',{method:'POST',credentials:'same-origin'})
      .then(function(r){return r.json()})
      .then(function(j){
        if(!j||!j.ok){showToast('自检失败');return}
        (j.results||[]).forEach(function(item){selfTestState[item.id]=item});
        renderSelfTest();
        var s=j.summary||{};
        if(sum){
          sum.className='pill '+(s.error>0?'err':s.degraded>0?'warn':'ok');
          sum.textContent=(s.ok||0)+'/'+(s.total||5)+' 正常'+(s.degraded?' · '+s.degraded+' 降级':'')+(s.error?' · '+s.error+' 异常':'');
        }
      })
      .catch(function(){showToast('自检请求中断')})
      .finally(function(){if(btn){btn.disabled=false;btn.textContent='运行自检'}});
  }

  function runInspect(sym){
    var input=document.getElementById('inspectInput');
    var s=String(sym||(input&&input.value)||'').trim().toUpperCase();
    if(!s){showToast('请输入标的代码');if(input)input.focus();return}
    if(input)input.value=s;
    var btn=document.getElementById('btnInspect');
    var meta=document.getElementById('inspectMeta');
    var box=document.getElementById('inspectResult');
    if(btn){btn.disabled=true;btn.textContent='查询中…'}
    if(meta){meta.className='pill';meta.textContent='正在透视 '+s+'…'}
    fetch('/api/admin/inspect',{
      method:'POST',credentials:'same-origin',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({symbol:s})
    }).then(function(r){return r.json()}).then(function(j){
      if(!j||!j.ok){showToast((j&&j.error)||'透视失败');if(meta)meta.textContent='查询失败';return}
      if(meta){meta.className='pill '+(j.quote?'ok':'warn');meta.textContent=j.symbol+' · '+(j.latencyMs||0)+'ms'}
      var q=j.quote,mc=j.marketCap,cr=j.cacheRows||[];
      var qHtml='';
      if(q){
        var chg=q.changePct!=null?((q.changePct>=0?'+':'')+q.changePct.toFixed(2)+'%'):'—';
        var chgCls=q.changePct!=null?(q.changePct>=0?'ir-up':'ir-dn'):'';
        qHtml='<div class="ir-tile"><div class="ir-k"><span>实时报价</span><span class="pill '+(q.stale?'warn':'ok')+'">'+(q.stale?'LKG 兜底':'实时')+'</span></div>'
          +'<div class="ir-v">$'+q.price.toLocaleString('en-US',{maximumFractionDigits:2})+' <small class="'+chgCls+'" style="font-size:13px">'+chg+'</small></div>'
          +'<div class="ir-s">源：'+esc(q.source)+' · '+(q.crypto?'加密现货':(q.currency||'USD'))+'</div></div>';
      }else{
        qHtml='<div class="ir-tile"><div class="ir-k"><span>实时报价</span><span class="pill err">未命中</span></div><div class="ir-v">—</div><div class="ir-s">状态：'+esc(j.quoteStatus||'missing')+'</div></div>';
      }
      var mcHtml='<div class="ir-tile"><div class="ir-k"><span>公司市值</span><span class="pill '+(mc?'ok':'')+'">'+(mc?'已命中':'无数据')+'</span></div>'
        +'<div class="ir-v">'+esc(mc?mc.formatted:'—')+'</div>'
        +'<div class="ir-s">'+(mc?('源：'+esc(mc.source)+(mc.stale?'（LKG）':'')):'该代码无市值或为加密资产')+'</div></div>';
      var cacheHtml='<div class="ir-tile"><div class="ir-k"><span>D1 缓存</span><span class="pill">'+(cr.length+' 键')+'</span></div>'
        +'<div class="ir-v">'+(cr.length?'已落库':'未落库')+'</div>'
        +'<div class="ir-s">'+(cr.length?cr.map(function(x){return esc(x.key)+' ('+esc(x.source)+' · '+fmtTime(x.updatedAt)+')'}).join('<br>'):'暂无对应 market_cache 记录')+'</div></div>';
      box.innerHTML=qHtml+mcHtml+cacheHtml;
      box.hidden=false;
    }).catch(function(){showToast('透视请求失败')}).finally(function(){if(btn){btn.disabled=false;btn.textContent='透视'}});
  }

  function refreshHoldings(sym,btnEl){
    if(btnEl){btnEl.disabled=true;btnEl.classList.add('is-spin')}
    fetch('/api/admin/holdings/refresh',{
      method:'POST',credentials:'same-origin',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify(sym?{symbol:sym}:{})
    }).then(function(r){return r.json()}).then(function(j){
      if(!j||!j.ok){showToast('刷新失败');return}
      var res=j.results||[];
      var okN=res.filter(function(x){return x.status==='ok'}).length;
      showToast(okN===res.length?('成分股已刷新（'+okN+'/'+res.length+' 实时写入 D1）'):('部分触发回源限流，已保留 D1 有效快照'));
      loadStatus();
    }).catch(function(){showToast('刷新请求失败')}).finally(function(){if(btnEl){btnEl.disabled=false;btnEl.classList.remove('is-spin')}});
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
      .finally(function(){if(!singleId&&btn){btn.disabled=false;btn.textContent='检测全部 11 源'}});
  }

  function buildReportText(){
    var d=lastStatus||{};
    var lines=['# My Portfolio 管理后台诊断报告'];
    lines.push('- 版本：'+(d.build||'${verLabel}')+' · 时间：'+fmtTime(d.serverTime||Date.now())+'（北京）');
    lines.push('- 数据库 D1：'+(d.db&&d.db.ok?('正常 ('+d.db.latencyMs+'ms)'):'异常')+' · 总占用 '+fmtBytes(d.storage&&d.storage.totalBytes));
    var sec=d.secrets||{};
    lines.push('- 密钥：AUTH='+(sec.authToken?'OK':'NO')+' / FINNHUB='+(sec.finnhubApiKey?'OK':'NO')+' / HOLDINGS='+(sec.holdingsSyncToken?'OK':'NO'));
    lines.push('- ETF 成分股：'+(d.holdings||[]).map(function(h){return h.symbol+':'+(h.fresh?'新鲜':'过期')+'('+h.count+'只,'+h.source+','+h.asOf+')'}).join(' | '));
    var stKeys=Object.keys(selfTestState);
    if(stKeys.length){
      lines.push('');
      lines.push('## 自家业务接口自检');
      stKeys.forEach(function(k){
        var r=selfTestState[k];
        lines.push('- '+r.endpoint+' ['+r.status+'] '+r.layer+' ('+r.source+') '+r.sample+' · '+r.latencyMs+'ms');
      });
    }
    var pKeys=Object.keys(probeState);
    if(pKeys.length){
      lines.push('');
      lines.push('## 上游 API 探针');
      pKeys.forEach(function(k){
        var r=probeState[k];
        lines.push('- '+r.name+' ['+r.status+'] HTTP '+(r.httpStatus||0)+' · '+(r.latencyMs||0)+'ms · '+(r.sample||r.detail||''));
      });
    }
    lines.push('');
    lines.push('## 最近前端报错（共 '+allLogs.length+' 条）');
    if(!allLogs.length)lines.push('- 无报错');
    else allLogs.slice(0,5).forEach(function(l){lines.push('- ['+(l.version||'?')+' '+fmtTime(l.ts)+'] '+l.message)});
    return lines.join('\\n');
  }

  function copyReport(){
    var text=buildReportText();
    if(navigator.clipboard&&navigator.clipboard.writeText){
      navigator.clipboard.writeText(text).then(function(){showToast('诊断报告已复制')}).catch(function(){showToast('复制失败')});
    }else{
      var ta=document.createElement('textarea');ta.value=text;document.body.appendChild(ta);ta.select();
      try{document.execCommand('copy');showToast('诊断报告已复制')}catch(e){showToast('复制失败')}
      ta.remove();
    }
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

  document.querySelectorAll('.main-seg button').forEach(function(btn){
    btn.addEventListener('click',function(){
      var view=btn.getAttribute('data-view');
      document.querySelectorAll('.main-seg button').forEach(function(b){
        var on=b===btn;b.classList.toggle('active',on);b.setAttribute('aria-selected',String(on));
      });
      document.querySelectorAll('.view-pane').forEach(function(p){p.hidden=p.id!=='view-'+view});
    });
  });

  document.getElementById('btnTheme').addEventListener('click',function(){
    var next=document.documentElement.dataset.theme==='dark'?'light':'dark';
    document.documentElement.dataset.theme=next;
    try{localStorage.setItem('wealth_dashboard_v2_theme',next)}catch(e){}
  });
  document.getElementById('btnRefresh').addEventListener('click',function(){loadStatus().then(function(){showToast('状态已刷新')})});
  document.getElementById('btnSelfTest').addEventListener('click',runSelfTest);
  document.getElementById('btnProbeAll').addEventListener('click',function(){runProbe('')});
  document.getElementById('btnCopyReportTop').addEventListener('click',copyReport);
  document.getElementById('btnCopyReportMob').addEventListener('click',copyReport);
  document.getElementById('btnCopyReportLogs').addEventListener('click',copyReport);
  document.getElementById('inspectForm').addEventListener('submit',function(e){e.preventDefault();runInspect()});
  document.querySelectorAll('[data-inspect-sym]').forEach(function(b){
    b.addEventListener('click',function(){runInspect(b.getAttribute('data-inspect-sym'))});
  });
  document.getElementById('btnRefreshAllEtf').addEventListener('click',function(){refreshHoldings('',this)});
  document.getElementById('holdingsGrid').addEventListener('click',function(e){
    var b=e.target&&e.target.closest('[data-refresh-etf]');
    if(b)refreshHoldings(b.getAttribute('data-refresh-etf'),b);
  });
  document.getElementById('btnExportAll').addEventListener('click',function(){
    var b=this;b.disabled=true;
    fetch('/api/admin/export',{credentials:'same-origin'}).then(function(r){return r.json()}).then(function(j){
      if(j&&j.ok){
        var dt=new Date().toISOString().slice(0,10);
        downloadJson('wealth-admin-backup-'+dt+'.json',j);
        showToast('全库备份已导出');
      }else showToast('导出失败');
    }).catch(function(){showToast('导出请求失败')}).finally(function(){b.disabled=false});
  });
  document.getElementById('btnClearStale').addEventListener('click',function(){clearCache({staleDays:7},'已清理 7 天前旧缓存')});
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
  document.getElementById('logSearch').addEventListener('input',function(){showAllLogs=false;renderLogs()});
  document.getElementById('logVerFilter').addEventListener('change',function(){showAllLogs=false;renderLogs()});
  document.getElementById('evUserFilter').addEventListener('change',function(){showAllEvents=false;renderEvents()});
  document.getElementById('evKindFilter').addEventListener('change',function(){showAllEvents=false;renderEvents()});

  var accForm=document.getElementById('accCreateForm');
  var newUserEl=document.getElementById('newAccUser');
  var newNameEl=document.getElementById('newAccName');
  var newPassEl=document.getElementById('newAccPass');
  var newMsgEl=document.getElementById('newAccMsg');
  function setCreateMsg(txt){if(newMsgEl)newMsgEl.textContent=txt||''}
  document.getElementById('btnToggleCreateAcc').addEventListener('click',function(){
    var open=accForm.hidden;accForm.hidden=!open;setCreateMsg('');
    if(open&&newUserEl)newUserEl.focus();
  });
  document.getElementById('btnCancelCreateAcc').addEventListener('click',function(){
    accForm.hidden=true;if(newUserEl)newUserEl.value='';if(newNameEl)newNameEl.value='';if(newPassEl)newPassEl.value='';setCreateMsg('');
  });
  document.getElementById('newAccEye').addEventListener('click',function(){
    var show=newPassEl.type==='password';newPassEl.type=show?'text':'password';
    this.setAttribute('aria-label',show?'隐藏密码':'显示密码');
    newPassEl.focus();
  });
  newUserEl.addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();if(newNameEl)newNameEl.focus();else newPassEl.focus()}});
  if(newNameEl)newNameEl.addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();newPassEl.focus()}});
  accForm.addEventListener('submit',function(e){
    e.preventDefault();
    var u=String(newUserEl.value||'').trim().toLowerCase();
    var n=String((newNameEl&&newNameEl.value)||'').trim();
    var p=String(newPassEl.value||'');
    if(!/^[a-z][a-z0-9._-]{2,31}$/.test(u)){setCreateMsg('用户名需以英文小写字母开头，3-32 位');newUserEl.focus();return}
    if(p.length<6){setCreateMsg('初始密码至少 6 位');newPassEl.focus();return}
    var btn=document.getElementById('btnSubmitCreateAcc');
    btn.disabled=true;setCreateMsg('');
    fetch('/api/accounts',{
      method:'POST',credentials:'same-origin',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({username:u,name:n,password:p})
    }).then(function(r){return r.json().then(function(j){return {status:r.status,body:j}})}).then(function(res){
      btn.disabled=false;
      if(res.status===200&&res.body&&res.body.ok){
        newUserEl.value='';if(newNameEl)newNameEl.value='';newPassEl.value='';accForm.hidden=true;setCreateMsg('');
        showToast('已创建账号 '+u);loadStatus();
      }else{
        var map={'username taken':'用户名已被占用','invalid username':'用户名格式不对','password too short':'密码至少 6 位'};
        var code=(res.body&&res.body.error)||res.status;
        setCreateMsg(map[code]||('创建失败：'+code));
      }
    }).catch(function(){btn.disabled=false;setCreateMsg('网络错误，请重试')});
  });

  document.getElementById('probeGrid').addEventListener('click',function(e){
    var b=e.target&&e.target.closest('[data-probe-one]');
    if(!b)return;
    b.disabled=true;b.classList.add('is-spin');
    runProbe(b.getAttribute('data-probe-one')).finally(function(){b.disabled=false;b.classList.remove('is-spin')});
  });

  document.getElementById('cacheList').addEventListener('click',function(e){
    var b=e.target&&e.target.closest('[data-del-key]');
    if(!b)return;
    clearCache({key:b.getAttribute('data-del-key')},'已删除缓存键');
  });

  document.getElementById('accList').addEventListener('click',function(e){
    var detBtn=e.target&&e.target.closest('[data-acc-detail]');
    if(detBtn){
      var did0=detBtn.getAttribute('data-acc-detail');
      var dbox=document.querySelector('[data-detail-box="'+did0+'"]');
      if(!dbox)return;
      if(!dbox.hidden){dbox.hidden=true;return}
      loadAccountDetail(did0,dbox);
      return;
    }
    var editRm=e.target&&e.target.closest('[data-edit-remark]');
    if(editRm){
      var eid=editRm.getAttribute('data-edit-remark');
      var cur=editRm.getAttribute('data-cur-remark')||'';
      var rrow=document.querySelector('[data-remark-row="'+eid+'"]');
      if(rrow){
        rrow.innerHTML='<div class="acc-reset-box"><input type="text" class="acc-reset-input" maxlength="24" placeholder="输入昵称/备注（留空清除）" value="'+esc(cur)+'" data-remark-input="'+eid+'">'
          +'<button type="button" class="btn btn-pri btn-sm" data-save-remark="'+eid+'">保存</button>'
          +'<button type="button" class="btn btn-soft btn-sm" data-cancel-remark="'+eid+'">取消</button></div>';
        var ri=rrow.querySelector('input');if(ri){ri.focus();ri.select()}
      }
      return;
    }
    var cancelRm=e.target&&e.target.closest('[data-cancel-remark]');
    if(cancelRm){
      var cid=cancelRm.getAttribute('data-cancel-remark');
      loadAccountDetail(cid,document.querySelector('[data-detail-box="'+cid+'"]'));
      return;
    }
    var saveRm=e.target&&e.target.closest('[data-save-remark]');
    if(saveRm){
      var sid=saveRm.getAttribute('data-save-remark');
      var rinp=document.querySelector('[data-remark-input="'+sid+'"]');
      var nextName=String((rinp&&rinp.value)||'').trim();
      saveRm.disabled=true;
      fetch('/api/accounts/'+sid,{
        method:'PATCH',credentials:'same-origin',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({name:nextName})
      }).then(function(r){return r.json()}).then(function(j){
        if(j&&j.ok){
          showToast(nextName?('备注已更新为 '+nextName):'已清除备注');
          loadStatus().then(function(){loadAccountDetail(sid,document.querySelector('[data-detail-box="'+sid+'"]'))});
        }else{saveRm.disabled=false;showToast('保存备注失败')}
      }).catch(function(){saveRm.disabled=false;showToast('请求失败')});
      return;
    }
    var expBtn=e.target&&e.target.closest('[data-acc-export]');
    if(expBtn){
      var exId=expBtn.getAttribute('data-acc-export');
      var exName=expBtn.getAttribute('data-acc-name')||('u'+exId);
      expBtn.disabled=true;
      fetch('/api/admin/accounts/export?id='+encodeURIComponent(exId),{credentials:'same-origin'})
        .then(function(r){return r.json()})
        .then(function(j){
          if(j&&j.ok){
            downloadJson('account-'+exName+'-'+new Date().toISOString().slice(0,10)+'.json',j);
            showToast('已导出 '+exName+' 账本备份');
          }else showToast('导出失败');
        }).catch(function(){showToast('请求失败')}).finally(function(){expBtn.disabled=false});
      return;
    }
    var snapNow=e.target&&e.target.closest('[data-acc-snap-now]');
    if(snapNow){
      var snId=Number(snapNow.getAttribute('data-acc-snap-now'));
      var snName=snapNow.getAttribute('data-acc-name')||'';
      snapNow.disabled=true;
      fetch('/api/admin/accounts/snapshot',{
        method:'POST',credentials:'same-origin',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({id:snId})
      }).then(function(r){return r.json()}).then(function(j){
        if(j&&j.ok){
          showToast('已为 '+snName+' 创建云端快照');
          loadStatus().then(function(){loadAccountDetail(snId,document.querySelector('[data-detail-box="'+snId+'"]'))});
        }else showToast((j&&j.error)||'快照创建失败');
      }).catch(function(){showToast('请求失败')}).finally(function(){snapNow.disabled=false});
      return;
    }
    var rstSnap=e.target&&e.target.closest('[data-snap-restore]');
    if(rstSnap){
      var snapId=Number(rstSnap.getAttribute('data-snap-restore'));
      var targetUid=Number(rstSnap.getAttribute('data-snap-uid'));
      var uName=rstSnap.getAttribute('data-acc-name')||'';
      if(!confirm('确认用这份云端快照覆盖恢复账号「'+uName+'」的云端账本？恢复后对方刷新页面即可同步。'))return;
      rstSnap.disabled=true;
      fetch('/api/admin/accounts/restore',{
        method:'POST',credentials:'same-origin',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({id:targetUid,snapshotId:snapId})
      }).then(function(r){return r.json()}).then(function(j){
        if(j&&j.ok){
          showToast('已恢复 '+uName+' 的快照数据');
          loadStatus().then(function(){loadAccountDetail(targetUid,document.querySelector('[data-detail-box="'+targetUid+'"]'))});
        }else{rstSnap.disabled=false;showToast((j&&j.error)||'恢复失败')}
      }).catch(function(){rstSnap.disabled=false;showToast('请求失败')});
      return;
    }
    var rstLedger=e.target&&e.target.closest('[data-acc-reset-ledger]');
    if(rstLedger){
      var rlId=Number(rstLedger.getAttribute('data-acc-reset-ledger'));
      var rlName=rstLedger.getAttribute('data-acc-name')||'';
      var isOwn=rstLedger.getAttribute('data-acc-owner')==='1';
      if(isOwn){
        var typed=prompt('你正在重置主账号「'+rlName+'」的云端账本（清空前会自动保存一份云端快照）。\\n\\n请输入主账号用户名 '+rlName+' 以确认：');
        if(typed!==rlName){if(typed!==null)showToast('用户名不匹配，已取消');return}
      }else{
        if(!confirm('确认重置账号「'+rlName+'」的云端账本？账号与密码保留，清空前会自动保存一份云端快照。'))return;
      }
      rstLedger.disabled=true;
      fetch('/api/admin/accounts/reset',{
        method:'POST',credentials:'same-origin',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({id:rlId})
      }).then(function(r){return r.json()}).then(function(j){
        if(j&&j.ok){
          showToast('已重置 '+rlName+' 账本（'+(j.snapshotSaved?'已自动留快照':'原账本为空')+'）');
          loadStatus().then(function(){loadAccountDetail(rlId,document.querySelector('[data-detail-box="'+rlId+'"]'))});
        }else{rstLedger.disabled=false;showToast((j&&j.error)||'重置失败')}
      }).catch(function(){rstLedger.disabled=false;showToast('请求失败')});
      return;
    }
    var reset=e.target&&e.target.closest('[data-acc-reset]');
    if(reset){
      var rid=reset.getAttribute('data-acc-reset');
      var rname=reset.getAttribute('data-acc-name')||'';
      var acts=document.querySelector('[data-acc-acts="'+rid+'"]');
      if(acts){
        acts.innerHTML='<div class="acc-reset-box"><input type="password" class="acc-reset-input" placeholder="新密码（至少 6 位）" data-reset-input="'+rid+'">'
          +'<button type="button" class="btn btn-pri btn-sm" data-acc-reset-ok="'+rid+'" data-acc-name="'+esc(rname)+'">确定</button>'
          +'<button type="button" class="btn btn-soft btn-sm" data-acc-reset-cancel="1">取消</button></div>';
        var inp=acts.querySelector('input');if(inp)inp.focus();
      }
      return;
    }
    if(e.target&&e.target.closest('[data-acc-reset-cancel]')){loadStatus();return}
    var resetOk=e.target&&e.target.closest('[data-acc-reset-ok]');
    if(resetOk){
      var okId=resetOk.getAttribute('data-acc-reset-ok');
      var okName=resetOk.getAttribute('data-acc-name')||'';
      var inpEl=document.querySelector('[data-reset-input="'+okId+'"]');
      var pw=String((inpEl&&inpEl.value)||'');
      if(pw.length<6){showToast('密码至少 6 位');if(inpEl)inpEl.focus();return}
      resetOk.disabled=true;
      fetch('/api/accounts/'+okId,{
        method:'PATCH',credentials:'same-origin',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({password:pw})
      }).then(function(r){return r.json()}).then(function(j){
        if(j&&j.ok){showToast('已重置 '+okName+' 的密码');loadStatus()}
        else{resetOk.disabled=false;showToast('重置失败')}
      }).catch(function(){resetOk.disabled=false;showToast('请求失败')});
      return;
    }
    var del=e.target&&e.target.closest('[data-acc-del]');
    if(del){
      var did=del.getAttribute('data-acc-del');
      var dname=del.getAttribute('data-acc-name')||'';
      if(!confirm('确认删除账号「'+dname+'」？删除前会自动导出一份该账号的 JSON 云端数据备份，此操作不可撤销。'))return;
      fetch('/api/accounts/'+did,{method:'DELETE',credentials:'same-origin'})
        .then(function(r){return r.json()})
        .then(function(j){
          if(j&&j.ok){
            if(j.exported)downloadJson('account-'+j.exported.username+'-'+Date.now()+'.json',j.exported);
            showToast('已删除 '+dname+' 并导出备份');loadStatus();
          }else showToast('删除失败');
        }).catch(function(){showToast('请求失败')});
      return;
    }
    var kick=e.target&&e.target.closest('[data-acc-kick]');
    if(kick){
      var id=Number(kick.getAttribute('data-acc-kick'));
      var name=kick.getAttribute('data-acc-name')||'';
      if(!confirm('确认强制下线账号「'+name+'」的所有设备会话？'))return;
      fetch('/api/admin/accounts/kick',{
        method:'POST',credentials:'same-origin',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({id:id})
      }).then(function(r){return r.json()}).then(function(j){
        if(j&&j.ok){showToast('已强制下线 '+name);loadStatus()}
        else showToast('操作失败');
      }).catch(function(){showToast('请求失败')});
      return;
    }
    var tog=e.target&&e.target.closest('[data-acc-toggle]');
    if(tog){
      var tid=Number(tog.getAttribute('data-acc-toggle'));
      var dis=tog.getAttribute('data-acc-dis')==='1';
      fetch('/api/accounts/'+tid,{
        method:'PATCH',credentials:'same-origin',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({disabled:dis})
      }).then(function(r){return r.json()}).then(function(j){
        if(j&&j.ok){showToast(dis?'已禁用该账号':'已启用该账号');loadStatus()}
        else showToast('操作失败');
      }).catch(function(){showToast('请求失败')});
    }
  });

  document.querySelectorAll('.seg button').forEach(function(btn){
    btn.addEventListener('click',function(){
      var tab=btn.getAttribute('data-subtab');
      document.querySelectorAll('.seg button').forEach(function(x){
        var on=x===btn;x.classList.toggle('active',on);x.setAttribute('aria-selected',String(on));
      });
      document.getElementById('logsPane').hidden=tab!=='logs';
      document.getElementById('eventsPane').hidden=tab!=='events';
      document.getElementById('btnClearLogs').hidden=tab!=='logs';
    });
  });

  renderSelfTest();
  renderProbes();
  loadStatus();
})();
</script>
</body>
</html>`;
}

export function adminPageResponse(username, buildVer) {
  return new Response(adminPageHTML(username, buildVer), {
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
<p>管理后台包含服务端缓存、成员管控与探针功能，请使用主账号登录查看。</p>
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
