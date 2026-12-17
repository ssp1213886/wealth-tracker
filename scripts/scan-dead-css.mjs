#!/usr/bin/env node
// 死样式静态扫描工具：比对 src/styles/*.css 中出现的所有 .class 和 #id，
// 找出在 public/index.html 与 src/app/*.js 中完全零引用的孤立选择器。
// 用法：node scripts/scan-dead-css.mjs

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const STYLE_DIR = path.join(ROOT, 'src', 'styles');
const APP_DIR = path.join(ROOT, 'src', 'app');

const corpusParts = [
  fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8'),
];
for (const file of fs.readdirSync(APP_DIR)) {
  if (file.endsWith('.js')) corpusParts.push(fs.readFileSync(path.join(APP_DIR, file), 'utf8'));
}
const corpus = corpusParts.join('\n');

// Framework7 运行时自动挂载的类名与已知动态前缀白名单，不误报
const RUNTIME_WHITELIST = new Set([
  'framework7-root', 'device-full-viewport', 'dark', 'ios', 'md', 'aurora',
  'page', 'page-content', 'view', 'views', 'navbar', 'toolbar', 'popup', 'sheet-modal',
  'card', 'list', 'block', 'panel', 'popover', 'dialog',
  // 动态拼接后缀类（如 'is-' + dir / 'pnl-' + ... / 'etf-' + ...）
  'is-up', 'is-down', 'is-flat', 'is-pos', 'is-neg', 'is-ok', 'is-warn', 'is-bad',
  'is-bull', 'is-bear', 'is-neutral', 'is-unknown', 'is-buy', 'is-sell', 'is-open',
  'is-on', 'is-active', 'is-off', 'is-collapsed', 'is-compact', 'is-filtered',
  'pnl-pos', 'pnl-neg', 'ms-pos', 'ms-neg',
  'qqqm', 'vgt', 'smh', 'voo',
]);

function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

const cssFiles = fs.readdirSync(STYLE_DIR)
  .filter((f) => f.endsWith('.css') && f !== 'index.css' && f !== 'f7-entry.css' && f !== 'tokens.css')
  .sort();

let totalDead = 0;
for (const file of cssFiles) {
  const raw = stripComments(fs.readFileSync(path.join(STYLE_DIR, file), 'utf8'));
  // 只扫描选择器部分（大括号外面）
  const selectorText = raw.replace(/\{[^{}]*\}/g, ' ');
  const tokens = new Set();
  const re = /([.#])([A-Za-z_][A-Za-z0-9_-]*)/g;
  let m;
  while ((m = re.exec(selectorText))) {
    const kind = m[1];
    const name = m[2];
    if (RUNTIME_WHITELIST.has(name)) continue;
    // 跳过数字/单位误判（如 .5px 不会匹配因为首字符是字母）
    tokens.add(kind + name);
  }
  const dead = [];
  for (const tok of tokens) {
    const name = tok.slice(1);
    // 简单词边界包含检测：只要 HTML 或 JS 源码里出现过该标识符就算有引用
    const wordRe = new RegExp('[^A-Za-z0-9_-]' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[^A-Za-z0-9_-]');
    if (!wordRe.test(corpus)) dead.push(tok);
  }
  dead.sort();
  totalDead += dead.length;
  console.log(`\n[${file}] dead candidates: ${dead.length}`);
  if (dead.length) console.log('  ' + dead.join(', '));
}
console.log(`\nTotal dead selector candidates: ${totalDead}`);
