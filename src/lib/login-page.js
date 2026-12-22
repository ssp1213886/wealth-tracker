// 登录页：由 Worker 内联返回。
//
// 为什么完全内联：静态资源在没登录时也该尽量少暴露，而且内联页不依赖 /assets，
// 也就不会被 Service Worker 当成"App 壳子"缓存下来（那会导致登出后永远看到旧界面）。

export function loginPageHTML(error) {
  const message = error ? String(error).slice(0, 120) : '';
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#f2f2f7">
<meta name="robots" content="noindex">
<title>登录 · My Portfolio</title>
<style>
:root{--bg:#f2f2f7;--card:#ffffff;--fg:#1d1d1f;--fg2:#6e6e73;--muted:#86868b;--rule:rgba(60,60,67,.14);--accent:#147a4b;--accent-d:#0f683f;--danger:#d93025;--glow:rgba(20,122,75,.11)}
@media (prefers-color-scheme:dark){:root{--bg:#000000;--card:#1c1c1e;--fg:#f5f5f7;--fg2:#a1a1a6;--muted:#8e8e93;--rule:rgba(84,84,88,.55);--accent:#34d380;--accent-d:#2bc474;--danger:#ff453a;--glow:rgba(52,211,128,.14)}}
*{box-sizing:border-box;margin:0;padding:0}
body{min-height:100dvh;display:grid;place-items:center;padding:24px;background:radial-gradient(640px 420px at 50% 18%,var(--glow),transparent 70%),var(--bg);color:var(--fg);font:15px/1.5 -apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI Variable Text","Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei UI",sans-serif;-webkit-text-size-adjust:100%}
.wrap{width:100%;max-width:360px;display:flex;flex-direction:column;align-items:center;text-align:center}
.logo{width:76px;height:76px;border-radius:20px;display:block;margin-bottom:14px;box-shadow:0 8px 24px rgba(15,23,42,.10)}
h1{font-size:22px;font-weight:700;letter-spacing:-.02em;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Display","Segoe UI Variable Display","Segoe UI","PingFang SC",sans-serif}
.sub{margin-top:4px;margin-bottom:22px;font-size:13px;color:var(--fg2);letter-spacing:.01em}
.group{width:100%;background:var(--card);border-radius:16px;border:.5px solid var(--rule);box-shadow:0 2px 12px rgba(15,23,42,.04);overflow:hidden}
.row{position:relative;display:flex;align-items:center;gap:12px;min-height:54px;padding:6px 14px 6px 16px;transition:background-color .16s ease}
.row+.row::before{content:"";position:absolute;top:0;left:16px;right:0;height:.5px;background:var(--rule)}
.row:focus-within{background:color-mix(in srgb,var(--accent) 5%,var(--card))}
.row label{width:54px;text-align:left;font-size:14px;font-weight:500;color:var(--fg);flex-shrink:0}
.row input{flex:1;min-width:0;min-height:42px;border:0;background:transparent;color:var(--fg);font:inherit;font-size:16px;outline:none}
.row input::placeholder{color:var(--muted);opacity:.72}
.eye{width:32px;height:32px;border:0;border-radius:999px;background:transparent;color:var(--muted);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex-shrink:0}
.eye svg{width:17px;height:17px;stroke:currentColor;fill:none;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
.submit{width:100%;min-height:48px;margin-top:16px;border:0;border-radius:14px;background:var(--accent);color:#fff;font:inherit;font-size:15px;font-weight:600;cursor:pointer;box-shadow:0 4px 14px rgba(20,122,75,.22);transition:opacity .15s ease,transform .12s ease}
.submit:active{transform:scale(.98)}
.submit:disabled{opacity:.6;cursor:default}
@media (prefers-color-scheme:dark){.submit{color:#031a0d}}
.err{margin-top:12px;font-size:13px;color:var(--danger);min-height:18px}
.hint{margin-top:10px;font-size:12px;color:var(--muted);line-height:1.5;letter-spacing:.01em}
</style>
</head>
<body>
<form class="wrap" id="loginForm">
<img class="logo" src="/icon-192.png" alt="">
<h1>My Portfolio</h1>
<p class="sub">请登录以同步云端持仓</p>
<div class="group">
  <div class="row">
    <label for="un">用户名</label>
    <input id="un" name="username" type="text" autocomplete="username" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="next" placeholder="输入用户名" required>
  </div>
  <div class="row">
    <label for="pw">密码</label>
    <input id="pw" name="password" type="password" autocomplete="current-password" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done" placeholder="输入密码" required>
    <button type="button" class="eye" id="pwEye" aria-label="显示密码"><svg viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg></button>
  </div>
</div>
<button type="submit" class="submit" id="go">登录</button>
<div class="err" id="err">${message}</div>
<div class="hint">登录状态将在本设备保留 90 天</div>
</form>
<script>
(function(){
  var form=document.getElementById('loginForm'),user=document.getElementById('un'),input=document.getElementById('pw'),btn=document.getElementById('go'),err=document.getElementById('err'),eye=document.getElementById('pwEye');
  if(eye){eye.addEventListener('click',function(){var show=input.type==='password';input.type=show?'text':'password';eye.setAttribute('aria-label',show?'隐藏密码':'显示密码');eye.innerHTML=show?'<svg viewBox="0 0 24 24"><path d="M17.94 17.94A10.94 10.94 0 0 1 12 19c-6.5 0-10-7-10-7a21.8 21.8 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 5c6.5 0 10 7 10 7a21.6 21.6 0 0 1-3.16 4.19"/><path d="m2 2 20 20"/></svg>':'<svg viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';input.focus()})}
  form.addEventListener('submit',function(e){
    e.preventDefault();
    var name=user.value.trim().toLowerCase();
    var value=input.value.trim();
    if(!name){err.textContent='请输入用户名';user.focus();return}
    if(!value){err.textContent='请输入密码';input.focus();return}
    btn.disabled=true;err.textContent='';
    fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:name,password:value})})
      .then(function(r){return r.json().catch(function(){return {}}).then(function(j){return {ok:r.ok,status:r.status,body:j}})})
      .then(function(res){
        if(res.ok&&res.body&&res.body.ok){location.replace('/');return}
        btn.disabled=false;
        err.textContent=res.status===429?'尝试次数过多，请过一会儿再试':(res.body&&res.body.error==='not configured'?'服务器没有配置密码':'用户名或密码不正确');
        input.select();
      })
      .catch(function(){btn.disabled=false;err.textContent='网络错误，请重试'});
  });
})();
</script>
</body>
</html>`;
}

export function loginPageResponse(error) {
  return new Response(loginPageHTML(error), {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store, max-age=0',
      'X-Robots-Tag': 'noindex',
    },
  });
}

/** 找不到页面时给人看的小页面（绝不吐裸 JSON —— 那玩意儿在手机上没法自查）。 */
export function notFoundPage() {
  return new Response(`<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#f2f2f7">
<meta name="robots" content="noindex">
<title>页面不存在 · My Portfolio</title>
<style>
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:#f2f2f7;color:#1d1d1f;font:15px -apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI","PingFang SC",sans-serif;text-align:center}
main{max-width:300px}
strong{font-size:17px;font-weight:600}
p{margin:10px 0 0;color:#6e6e73;font-size:14px;line-height:1.6}
a{display:inline-block;margin-top:18px;min-height:44px;line-height:44px;padding:0 20px;border-radius:12px;background:#147a4b;color:#fff;text-decoration:none;font-weight:600;font-size:14px}
</style>
</head>
<body>
<main>
<strong>页面不存在</strong>
<p>这个地址没有对应的页面。如果你刚才是从旧书签打开的，回到首页即可。</p>
<a href="/">回到首页</a>
</main>
</body>
</html>`, {
    status: 404,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store, max-age=0',
      'X-Robots-Tag': 'noindex',
    },
  });
}
