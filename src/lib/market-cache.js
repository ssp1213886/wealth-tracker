// D1 持久化行情兜底层（Last-Known-Good Cache）。
//
// 为什么在 Edge Cache 之外再加一层 D1：
//   Cloudflare 边缘缓存会随节点冷启动被驱逐；一旦上游（Yahoo / CoinGecko / StockAnalysis）
//   同时限流或瞬时超时，前端就会退化成空白的「—」或 502。
//   把最近一次成功抓到的快照异步写入 D1（经由 ctx.waitUntil，不拖慢正常响应），
//   上游抽风时立刻回落最近一次有效值并标记 stale: true，做到零白块。
//
// 兼容无 DB 环境（如单测或未绑定 D1）：所有函数静默降级为未命中/空操作，永不抛错。

const ensuredDbs = new WeakSet();

function hasDb(env) {
  return !!(env && env.DB && typeof env.DB.prepare === 'function');
}

export async function ensureMarketCacheTable(env) {
  if (!hasDb(env)) return false;
  if (ensuredDbs.has(env.DB)) return true;
  try {
    await env.DB.prepare(
      'CREATE TABLE IF NOT EXISTS market_cache (cache_key TEXT PRIMARY KEY, payload TEXT NOT NULL, updated_at INTEGER NOT NULL, source TEXT NOT NULL DEFAULT \'\')',
    ).run();
    ensuredDbs.add(env.DB);
    return true;
  } catch {
    return false;
  }
}

/** 读取单条持久化快照；超龄或不存在返回 null。 */
export async function lkgGet(env, key, maxAgeMs = 7 * 24 * 60 * 60 * 1000) {
  if (!key || !await ensureMarketCacheTable(env)) return null;
  try {
    const row = await env.DB.prepare(
      'SELECT payload, updated_at, source FROM market_cache WHERE cache_key = ?',
    ).bind(String(key)).first();
    if (!row || !row.payload) return null;
    const updatedAt = Number(row.updated_at) || 0;
    if (maxAgeMs > 0 && updatedAt > 0 && Date.now() - updatedAt > maxAgeMs) return null;
    return {
      payload: JSON.parse(row.payload),
      updatedAt,
      source: row.source || '',
    };
  } catch {
    return null;
  }
}

/** 批量读取多条快照（单次 D1 查询），返回 { key: { payload, updatedAt, source } }。 */
export async function lkgGetMany(env, keys, maxAgeMs = 7 * 24 * 60 * 60 * 1000) {
  const out = {};
  const list = Array.from(new Set((keys || []).map((k) => String(k || '')).filter(Boolean))).slice(0, 60);
  if (!list.length || !await ensureMarketCacheTable(env)) return out;
  try {
    const placeholders = list.map(() => '?').join(',');
    const res = await env.DB.prepare(
      'SELECT cache_key, payload, updated_at, source FROM market_cache WHERE cache_key IN (' + placeholders + ')',
    ).bind(...list).all();
    const now = Date.now();
    ((res && res.results) || []).forEach((row) => {
      if (!row || !row.cache_key || !row.payload) return;
      const updatedAt = Number(row.updated_at) || 0;
      if (maxAgeMs > 0 && updatedAt > 0 && now - updatedAt > maxAgeMs) return;
      try {
        out[row.cache_key] = {
          payload: JSON.parse(row.payload),
          updatedAt,
          source: row.source || '',
        };
      } catch {
        /* 坏 JSON 忽略 */
      }
    });
  } catch {
    /* 读取失败不影响主流程 */
  }
  return out;
}

/** 写入单条快照（upsert，尽力而为）。 */
export async function lkgPut(env, key, payload, source = '') {
  if (!key || payload === undefined || !await ensureMarketCacheTable(env)) return;
  try {
    const text = JSON.stringify(payload);
    // 保护：单条快照不超过 256KB，防止异常大响应塞爆 D1
    if (text.length > 262144) return;
    await env.DB.prepare(
      'INSERT INTO market_cache (cache_key, payload, updated_at, source) VALUES (?, ?, ?, ?) ON CONFLICT(cache_key) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at, source = excluded.source',
    ).bind(String(key), text, Date.now(), String(source || '').slice(0, 32)).run();
  } catch {
    /* 写入失败不影响接口返回 */
  }
}

/** 批量写入多条快照（单次 D1 batch，适合观察列表与市值）。 */
export async function lkgPutMany(env, entries) {
  const list = (entries || []).filter((e) => e && e.key && e.payload !== undefined).slice(0, 60);
  if (!list.length || !await ensureMarketCacheTable(env)) return;
  try {
    const now = Date.now();
    const stmts = [];
    list.forEach((e) => {
      const text = JSON.stringify(e.payload);
      if (text.length > 262144) return;
      stmts.push(
        env.DB.prepare(
          'INSERT INTO market_cache (cache_key, payload, updated_at, source) VALUES (?, ?, ?, ?) ON CONFLICT(cache_key) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at, source = excluded.source',
        ).bind(String(e.key), text, now, String(e.source || '').slice(0, 32)),
      );
    });
    if (!stmts.length) return;
    if (typeof env.DB.batch === 'function') await env.DB.batch(stmts);
    else for (const s of stmts) await s.run();
  } catch {
    /* 忽略 */
  }
}

/** 辅助：有 bg(ctx.waitUntil) 就挂后台，否则不阻塞返回。 */
export function runBg(bg, promise) {
  const safe = Promise.resolve(promise).catch(() => {});
  if (typeof bg === 'function') {
    bg(safe);
    return;
  }
  return safe;
}
