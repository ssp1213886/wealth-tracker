#!/usr/bin/env node
// ETF 前 25 大持仓定时同步脚本（L1 稳压层）：
// 在非 Cloudflare IP（GitHub Actions Runner 或本地机器）上抓取 stockanalysis.com 的三只 ETF 前 25 大，
// 经 validHoldingList + agreesWithStatic 双重校验后：
//   1) 若提供 --write-static，直接更新 src/lib/holdings-static.js（变更时自动提交）；
//   2) 若配置 HOLDINGS_SYNC_URL + AUTH_TOKEN 环境变量，POST 到 /api/holdings/seed 直接刷新云端 D1 与边缘缓存。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleHoldings, validHoldingList, agreesWithStatic } from '../src/lib/quotes.js';
import { STATIC_HOLDINGS, HOLDINGS_SYMBOLS } from '../src/lib/holdings-static.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STATIC_FILE = path.join(ROOT, 'src', 'lib', 'holdings-static.js');
const writeStatic = process.argv.includes('--write-static');

function isoDateOf(raw) {
  if (!raw) return new Date().toISOString().slice(0, 10);
  const parsed = Date.parse(raw);
  if (!Number.isFinite(parsed)) return String(raw);
  return new Date(parsed).toISOString().slice(0, 10);
}

async function fetchAll() {
  const results = [];
  for (const sym of HOLDINGS_SYMBOLS) {
    const url = new URL(`https://sync.local/api/holdings?symbol=${sym}`);
    const res = await handleHoldings(new Request(url), url);
    if (res.status !== 200 || !res.body || res.body.source !== 'stockanalysis') {
      console.warn(`[skip] ${sym}: 未拿到实时 stockanalysis 榜单（source=${res.body && res.body.source}）`);
      continue;
    }
    const list = res.body.list;
    if (!validHoldingList(list, 25) || !agreesWithStatic(list, sym)) {
      console.warn(`[reject] ${sym}: 校验未通过`);
      continue;
    }
    const sum = list.reduce((s, r) => s + (Number(r.weight) || 0), 0);
    console.log(`[ok] ${sym}: ${list.length} 只 · 覆盖 ${sum.toFixed(2)}% · asOf ${res.body.asOf || 'N/A'}`);
    results.push({
      symbol: sym,
      name: STATIC_HOLDINGS[sym].name,
      asOf: isoDateOf(res.body.asOf),
      source: 'stockanalysis',
      list,
    });
  }
  return results;
}

function renderStaticModule(items) {
  const merged = {};
  for (const sym of HOLDINGS_SYMBOLS) {
    const fresh = items.find((x) => x.symbol === sym);
    merged[sym] = fresh
      ? { symbol: sym, name: fresh.name, asOf: fresh.asOf, source: 'static', list: fresh.list }
      : STATIC_HOLDINGS[sym];
  }
  const today = new Date().toISOString().slice(0, 10);
  const lines = [
    '// ETF 前 25 大构成股的静态兜底榜单（L4 兜底层，由 scripts/sync-holdings.mjs 定期自动同步）。',
    '// 运行时按四级兜底链：L1(D1 定时真源) → L2(Worker 实时直抓) → L3(D1 历史快照/备源) → L4(本文件)。',
    `// 最近同步日期：${today}（来源：stockanalysis.com/etf/{qqqm,vgt,smh}/holdings/）。`,
    '',
    'export const STATIC_HOLDINGS = {',
  ];
  for (const sym of HOLDINGS_SYMBOLS) {
    const entry = merged[sym];
    lines.push(`  ${sym}: {`);
    lines.push(`    symbol: ${JSON.stringify(entry.symbol)},`);
    lines.push(`    name: ${JSON.stringify(entry.name)},`);
    lines.push(`    asOf: ${JSON.stringify(entry.asOf)},`);
    lines.push(`    source: 'static',`);
    lines.push('    list: [');
    for (const row of entry.list) {
      lines.push(`      { sym: ${JSON.stringify(row.sym)}, name: ${JSON.stringify(row.name)}, weight: ${Number(row.weight)} },`);
    }
    lines.push('    ],');
    lines.push('  },');
  }
  lines.push('};');
  lines.push('');
  lines.push('export const HOLDINGS_SYMBOLS = Object.keys(STATIC_HOLDINGS);');
  lines.push('');
  return lines.join('\n');
}

const items = await fetchAll();
if (!items.length) {
  console.error('没有获取到任何有效的实时榜单，退出。');
  process.exit(1);
}

if (writeStatic) {
  const next = renderStaticModule(items);
  const prev = fs.existsSync(STATIC_FILE) ? fs.readFileSync(STATIC_FILE, 'utf8') : '';
  if (next !== prev) {
    fs.writeFileSync(STATIC_FILE, next, 'utf8');
    console.log('已更新 src/lib/holdings-static.js');
  } else {
    console.log('src/lib/holdings-static.js 无变化');
  }
}

const seedUrl = String(process.env.HOLDINGS_SYNC_URL || '').trim();
const token = String(process.env.HOLDINGS_SYNC_TOKEN || process.env.AUTH_TOKEN || '').trim();
if (seedUrl && token) {
  const res = await fetch(seedUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + token,
    },
    body: JSON.stringify({ items }),
  });
  const text = await res.text();
  if (!res.ok) {
    console.error(`推送 D1 失败 (${res.status}): ${text}`);
    process.exit(1);
  }
  console.log('已推送最新 25 行榜单到云端 D1：', text);
} else if (seedUrl) {
  console.log('未配置 HOLDINGS_SYNC_TOKEN，本次仅完成本地静态快照核对。');
}
