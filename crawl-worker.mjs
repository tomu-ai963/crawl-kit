// Cloudflare Workers 用ミドルウェア（Crawl Kit）
// - ボットと脆弱性スキャン（suspicious）のリクエストだけを記録する。人間のアクセスは IP も含めて保存しない
// - 応答はハンドラーが返したものをそのまま返し、記録は ctx.waitUntil で後から行う（記録の失敗は応答に影響しない）
// - GET {dashboard.path}（既定 /__crawl）に Basic 認証付きのダッシュボード（?format=json で JSON）
//
// 使い方（既存 Worker に組み込む）:
//   import crawlConfig from "./crawl.config.json";
//   import { withCrawlLog, withCrawlScheduled } from "./crawl-worker.mjs";
//   export default {
//     fetch: withCrawlLog(crawlConfig, yourExistingFetch),
//     scheduled: withCrawlScheduled(crawlConfig), // 保持期間の削除と Discord のまとめ（任意）
//   };
//
// ⚠ 静的アセット（assets）を使う場合、wrangler の設定で "run_worker_first" を指定しないと、
//   アセットが Worker を通らずに返り記録されない（README 参照）。
import {
  VERSION as LIB_VERSION,
  checkConfig,
  resolveConfig,
  buildRecord,
  isDashboard,
  writeStatements,
  purgeQuery,
  purgeAuxQueries,
  createMemoryLimiter,
  parseFilters,
  yesterdayFilters,
  summaryQueries,
  shapeSummary,
  basicPassword,
  safeEqual,
  renderDashboard,
  buildDigest,
} from "./crawl-lib.mjs";
import RANGES from "./crawl-ranges.json" with { type: "json" };

// 版の番号（crawl-lib.mjs と同じでなければ、片方だけ差し替えたことになる。crawl-ranges.mjs も crawl-lib.mjs と照合する）
export const VERSION = "0.2.0";
if (LIB_VERSION !== VERSION)
  throw new Error(`crawl-worker.mjs (${VERSION}) と crawl-lib.mjs (${LIB_VERSION}) の版が違います。kit のファイルは丸ごと差し替えてください`);

// ダッシュボードのパスワードの最低文字数（短いと総当たりで破られる）
export const MIN_TOKEN_LENGTH = 16;

const SECURITY_HEADERS = {
  "cache-control": "no-store",
  "x-robots-tag": "noindex, nofollow",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
};

// ---- 保存先のアダプター ----
// { kind, write(row, { config, now }), summary(config, filters) | null, purge(site, beforeIso, { config, now }) }
// 後から Analytics Engine などを足すときは、この形のオブジェクトを options.store で渡す

/** D1 に保存する */
export function createD1Store(db) {
  return {
    kind: "d1",
    // 上限の数え上げ・記録・超過の件数を 1 回の batch（トランザクション）で行う
    async write(row, { config, now = new Date() } = {}) {
      const stmts = writeStatements(config ?? { siteId: row.site }, row, now);
      await db.batch(stmts.map((q) => db.prepare(q.sql).bind(...q.params)));
    },
    async summary(config, f) {
      const queries = Object.entries(summaryQueries(config, f));
      const results = await db.batch(queries.map(([, q]) => db.prepare(q.sql).bind(...q.params)));
      return shapeSummary(f, Object.fromEntries(queries.map(([name], i) => [name, results[i]?.results ?? []])));
    },
    async purge(site, before, { config, now = new Date() } = {}) {
      let total = 0;
      if (config) for (const q of purgeAuxQueries(config, site, now)) await db.prepare(q.sql).bind(...q.params).run();
      // 一度に消す件数を絞って繰り返す（D1 の1回の処理を短く保つ）
      for (let i = 0; i < 50; i++) {
        const q = purgeQuery(site, before);
        const r = await db.prepare(q.sql).bind(...q.params).run();
        const n = r?.meta?.changes ?? 0;
        total += n;
        if (n < q.params[2]) break;
      }
      return total;
    },
  };
}

/**
 * 保存先が無いとき: console に1行ずつ出すだけ（ダッシュボードは「保存先なし」と表示）。
 * limiter（createMemoryLimiter）を渡すと、上限を超えた分は出さない（その分で最初の1回だけ知らせる）
 */
export function createConsoleStore(limiter = null) {
  return {
    kind: "console",
    async write(row, { now = new Date() } = {}) {
      const r = limiter ? limiter.check(row, now) : "ok";
      if (r === "ok") console.log(`[crawl] ${JSON.stringify(row)}`);
      else if (r === "first-drop") console.log(`[crawl] 上限を超えたため、この IP・カテゴリの記録を止めます（${row.category}）`);
    },
    summary: null,
    async purge() {
      return 0;
    },
  };
}

/** env から保存先を決める（D1 の binding があれば D1、無ければ console） */
export function resolveStore(config, env, limiter = null) {
  const db = env?.[resolveConfig(config).storage.binding];
  return db && typeof db.prepare === "function" ? createD1Store(db) : createConsoleStore(limiter);
}

// ---- ダッシュボード ----
function respond(body, status, type, extra = {}) {
  return new Response(body, { status, headers: { "content-type": type, ...SECURITY_HEADERS, ...extra } });
}
const TEXT = "text/plain; charset=utf-8";

/** ダッシュボードの応答（認証・絞り込み・HTML / JSON） */
export async function crawlDashboard(config, request, env, options = {}) {
  const cfg = resolveConfig(config);
  const token = env?.CRAWL_TOKEN;
  if (typeof token !== "string" || token.length < MIN_TOKEN_LENGTH) {
    if (token) console.error(`[crawl] CRAWL_TOKEN が短すぎるため、ダッシュボードを無効にしています（${MIN_TOKEN_LENGTH} 文字以上）`);
    return respond("Not Found", 404, TEXT);
  }
  const password = basicPassword(request.headers.get("authorization"));
  // パスワードが無いときも比較して、応答までの時間をそろえる
  const ok = await safeEqual(password ?? "", token);
  if (password == null || !ok) {
    return respond("認証が必要です", 401, TEXT, { "www-authenticate": 'Basic realm="crawl-kit", charset="UTF-8"' });
  }
  if (request.method !== "GET" && request.method !== "HEAD") return respond("Method Not Allowed", 405, TEXT, { allow: "GET, HEAD" });

  const url = new URL(request.url);
  const f = parseFilters(cfg, url.searchParams, options.now?.() ?? new Date());
  const store = options.store?.(env) ?? resolveStore(cfg, env);
  let summary = null;
  if (store.summary) {
    try {
      summary = await store.summary(cfg, f);
    } catch (e) {
      console.error("[crawl] 集計に失敗しました", e);
      return respond("集計に失敗しました（schema.sql を D1 に適用したか確認してください）", 500, TEXT);
    }
  }
  const head = request.method === "HEAD";
  if (url.searchParams.get("format") === "json") {
    const body = JSON.stringify(summary ?? { error: "保存先（D1）がありません", storage: store.kind }, null, 2);
    return respond(head ? null : body, 200, "application/json; charset=utf-8");
  }
  return respond(head ? null : renderDashboard(cfg, summary, f), 200, "text/html; charset=utf-8");
}

// ---- 記録 ----
function requestInfo(request, status) {
  const url = new URL(request.url);
  return {
    method: request.method,
    path: url.pathname, // クエリは保存しない（トークンなどが入っていることがある）
    ua: request.headers.get("user-agent"),
    ip: request.headers.get("cf-connecting-ip"),
    country: request.cf?.country ?? null,
    status,
  };
}

/**
 * 既存の fetch ハンドラーを包む。
 * options: { ranges（crawl-ranges.json の中身。既定は同梱のもの）, store(env)（保存先を差し替える）, now() }
 */
export function withCrawlLog(config, handler, options = {}) {
  const { errors, warnings } = checkConfig(config);
  if (errors.length) throw new Error(`crawl.config.json: ${errors.join(" / ")}`);
  warnings.forEach((w) => console.warn(`[crawl] ⚠ ${w}`));
  const cfg = resolveConfig(config);
  const ranges = options.ranges ?? RANGES;
  // D1 が無いときの上限（Worker のインスタンスの中だけで数える）
  const limiter = createMemoryLimiter(cfg);

  return async (request, env, ctx) => {
    const { pathname } = new URL(request.url);
    if (isDashboard(cfg, pathname)) return crawlDashboard(cfg, request, env, options);

    let response;
    let error;
    try {
      response = await handler(request, env, ctx);
    } catch (e) {
      error = e;
    }

    // 記録（ここで何が起きても応答には影響させない）
    try {
      const now = options.now?.() ?? new Date();
      const row = buildRecord(cfg, requestInfo(request, error ? 500 : response?.status), ranges, now);
      if (row) {
        const task = Promise.resolve()
          .then(() => (options.store?.(env) ?? resolveStore(cfg, env, limiter)).write(row, { config: cfg, now }))
          .catch((e) => console.error("[crawl] 記録に失敗しました", e));
        if (typeof ctx?.waitUntil === "function") ctx.waitUntil(task);
      }
    } catch (e) {
      console.error("[crawl] 記録の準備に失敗しました", e);
    }

    if (error) throw error;
    return response;
  };
}

// ---- 定期処理（cron） ----
const DISCORD = /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/;

/**
 * 保持期間を過ぎた行の削除と、Discord への前日のまとめ（CRAWL_DISCORD_WEBHOOK があるとき）。
 * 失敗しても例外は投げず、console.error に出して結果を返す
 */
export async function runCrawlMaintenance(config, env, options = {}) {
  const cfg = resolveConfig(config);
  const now = options.now?.() ?? new Date();
  const store = options.store?.(env) ?? resolveStore(cfg, env);
  const result = { purged: 0, notified: false };
  try {
    const before = new Date(now.getTime() - cfg.retentionDays * 86400000).toISOString();
    result.purged = await store.purge(cfg.siteId, before, { config: cfg, now });
  } catch (e) {
    console.error("[crawl] 古い記録の削除に失敗しました", e);
  }
  const hook = env?.CRAWL_DISCORD_WEBHOOK;
  if (hook && store.summary) {
    if (!DISCORD.test(hook)) {
      console.error("[crawl] CRAWL_DISCORD_WEBHOOK が Discord の webhook の URL ではないため、送りません");
      return result;
    }
    try {
      const f = yesterdayFilters(cfg, now);
      const summary = await store.summary(cfg, f);
      const doFetch = options.fetch ?? fetch;
      // allowed_mentions を空にして、@everyone などで通知が飛ばないようにする
      const res = await doFetch(hook, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ content: buildDigest(cfg, summary, f.label), allowed_mentions: { parse: [] } }),
      });
      result.notified = res.ok;
      if (!res.ok) console.error(`[crawl] Discord への送信に失敗しました（${res.status}）`);
    } catch (e) {
      console.error("[crawl] Discord への送信に失敗しました", e);
    }
  }
  return result;
}

/**
 * scheduled ハンドラーを作る。config.cron を書いた場合は、その cron のときだけ動く（ほかの cron と同居できる）。
 * handler を渡すと、そのあとで既存の scheduled も呼ぶ
 */
export function withCrawlScheduled(config, handler, options = {}) {
  const cfg = resolveConfig(config);
  return async (controller, env, ctx) => {
    if (!cfg.cron || controller?.cron === cfg.cron) {
      const task = runCrawlMaintenance(cfg, env, options);
      if (typeof ctx?.waitUntil === "function") ctx.waitUntil(task);
      else await task;
    }
    if (handler) return handler(controller, env, ctx);
  };
}
