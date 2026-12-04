import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  VERSION,
  BOTS,
  RANGE_SOURCES,
  CATEGORIES,
  detectBot,
  parseIp,
  parseCidr,
  ipInCidr,
  ipInRanges,
  verifyBot,
  checkRanges,
  extractPrefixes,
  checkConfig,
  isSuspicious,
  isDisallowed,
  isIgnored,
  buildRecord,
  parseFilters,
  yesterdayFilters,
  basicPassword,
  safeEqual,
  renderDashboard,
  buildDigest,
  shapeSummary,
} from "../crawl-lib.mjs";
import {
  VERSION as WORKER_VERSION,
  withCrawlLog,
  withCrawlScheduled,
  runCrawlMaintenance,
  createD1Store,
  createConsoleStore,
  resolveStore,
} from "../crawl-worker.mjs";
import { VERSION as RANGES_VERSION, fetchAll, main as rangesMain } from "../crawl-ranges.mjs";

const RANGES_CLI = fileURLToPath(new URL("../crawl-ranges.mjs", import.meta.url));
const SNAPSHOT = JSON.parse(readFileSync(new URL("../crawl-ranges.json", import.meta.url), "utf8"));
const SAMPLE = JSON.parse(readFileSync(new URL("../crawl.config.json", import.meta.url), "utf8"));
const SCHEMA = readFileSync(new URL("../schema.sql", import.meta.url), "utf8");

const CONFIG = { ...SAMPLE, siteId: "test-app" };
const TOKEN = "correct-horse-battery-staple-42";

// テスト用の IP 範囲（ドキュメント用のアドレス帯）
const RANGES = {
  fetchedAt: "2026-12-04",
  sets: {
    "openai-gptbot": { url: "https://openai.com/gptbot.json", fetchedAt: "2026-12-04", prefixes: ["192.0.2.0/24", "2001:db8:10::/48"] },
    anthropic: { url: "https://claude.com/crawling/bots.json", fetchedAt: "2026-12-04", prefixes: ["198.51.100.0/25"] },
  },
};

const UA = {
  chrome: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  android: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36",
  firefox: "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0",
  edge: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0",
  cubot: "Mozilla/5.0 (Linux; Android 10; CUBOT X30) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
  gptbot: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.4; +https://openai.com/gptbot",
  claudeUser: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-User/1.0; +Claude-User@anthropic.com)",
  claudeBot: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)",
};

// ---- 偽の D1（node:sqlite で SQL を実際に実行する） ----
let sqlite = null;
try {
  sqlite = await import("node:sqlite");
} catch {
  // Node 22.5 より前は node:sqlite が無い → D1 のテストはスキップ
}

function fakeD1() {
  const db = new sqlite.DatabaseSync(":memory:");
  db.exec(SCHEMA);
  const stmt = (sql, params = []) => ({
    bind: (...p) => stmt(sql, p),
    async all() {
      return { results: db.prepare(sql).all(...params), success: true };
    },
    async first() {
      return db.prepare(sql).get(...params) ?? null;
    },
    async run() {
      const r = db.prepare(sql).run(...params);
      return { success: true, meta: { changes: Number(r.changes) } };
    },
  });
  return {
    raw: db,
    prepare: (sql) => stmt(sql),
    batch: (stmts) => Promise.all(stmts.map((s) => s.all())),
  };
}

const req = (path, { ua = UA.chrome, ip = "203.0.113.9", auth, method = "GET", country = "JP" } = {}) => {
  const headers = { "user-agent": ua, "cf-connecting-ip": ip };
  if (auth) headers.authorization = auth;
  const r = new Request(`https://app.example.dev${path}`, { method, headers });
  Object.defineProperty(r, "cf", { value: { country } });
  return r;
};
const basic = (user, pass) => "Basic " + btoa(String.fromCharCode(...new TextEncoder().encode(`${user}:${pass}`)));

function ctxSpy() {
  const tasks = [];
  return { tasks, waitUntil: (p) => tasks.push(p), settle: () => Promise.all(tasks) };
}

function memoryStore() {
  const rows = [];
  return { rows, store: () => ({ kind: "memory", write: async (r) => void rows.push(r), summary: null, purge: async () => 0 }) };
}

// ---- 判定表 ----
test("判定表: 代表的な UA のボット名とカテゴリ", () => {
  const cases = [
    [UA.gptbot, "GPTBot", "training"],
    [UA.claudeBot, "ClaudeBot", "training"],
    ["CCBot/2.0 (https://commoncrawl.org/faq/)", "CCBot", "training"],
    ["meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)", "meta-externalagent", "training"],
    ["Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; OAI-SearchBot/1.4; robots.txt; +https://openai.com/searchbot", "OAI-SearchBot", "search"],
    ["Mozilla/5.0 (compatible; Claude-SearchBot/1.0)", "Claude-SearchBot", "search"],
    ["Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)", "PerplexityBot", "search"],
    ["Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot", "ChatGPT-User", "user"],
    [UA.claudeUser, "Claude-User", "user"],
    ["Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Perplexity-User/1.0; +https://perplexity.ai/perplexity-user)", "Perplexity-User", "user"],
    ["Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)", "Google-Agent", "user"],
    ["Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", "Googlebot", "search-engine"],
    ["Googlebot-Image/1.0", "Googlebot", "search-engine"],
    ["Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm) Chrome/116.0.1938.76 Safari/537.36", "bingbot", "search-engine"],
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/13.1.1 Safari/605.1.15 (Applebot/0.1; +http://www.apple.com/go/applebot)", "Applebot", "search-engine"],
    ["Mozilla/5.0 (compatible; GoogleOther)", "GoogleOther", "other-bot"],
    ["facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)", "facebookexternalhit", "other-bot"],
    ["curl/8.9.1", "curl", "other-bot"],
    ["python-requests/2.32.3", "python-requests", "other-bot"],
    ["Mozilla/5.0 (compatible; SomeNewBot/2.1; +https://example.com/bot)", "SomeNewBot", "other-bot"],
    ["", "(UA なし)", "other-bot"],
  ];
  for (const [ua, name, category] of cases) {
    const b = detectBot(ua);
    assert.ok(b, `判定されない: ${ua}`);
    assert.equal(b.name, name, ua);
    assert.equal(b.category, category, ua);
  }
});

test("判定表: 人間（ブラウザ）の UA は null で、記録もされない", () => {
  const apps = ["Dalvik/2.1.0 (Linux; U; Android 14; Pixel 8 Build/AP2A.240805.005)", "MyApp/3.2.1 CFNetwork/1568.100.1 Darwin/24.0.0"];
  for (const ua of [UA.chrome, UA.iphone, UA.android, UA.firefox, UA.edge, UA.cubot, ...apps]) {
    assert.equal(detectBot(ua), null, ua);
    assert.equal(buildRecord(CONFIG, { path: "/", ua, ip: "203.0.113.9", status: 200 }, RANGES), null, ua);
  }
});

test("判定表: 表の各行は自分の名前で判定でき、カテゴリと IP 範囲のキーが正しい", () => {
  for (const b of BOTS) {
    for (const token of b.tokens ?? [b.name]) {
      const got = detectBot(`Mozilla/5.0 (compatible; ${token}/1.0; +https://example.com)`);
      assert.equal(got?.name, b.name, `${token} が ${got?.name} と判定された（上の行に隠れている）`);
    }
    assert.ok(CATEGORIES.includes(b.category) && b.category !== "human", b.name);
    if (b.ranges) assert.ok(RANGE_SOURCES[b.ranges], `${b.name} の ranges「${b.ranges}」が RANGE_SOURCES にない`);
  }
  // 似た名前を取り違えない
  assert.equal(detectBot(UA.claudeUser).name, "Claude-User");
  assert.equal(detectBot("Mozilla/5.0 (compatible; GoogleOther-Image/1.0)").name, "GoogleOther");
});

// ---- CIDR ----
test("CIDR: IPv4 の境界値", () => {
  assert.ok(ipInCidr("192.0.2.0", "192.0.2.0/24"));
  assert.ok(ipInCidr("192.0.2.255", "192.0.2.0/24"));
  assert.ok(!ipInCidr("192.0.3.0", "192.0.2.0/24"));
  assert.ok(!ipInCidr("192.0.1.255", "192.0.2.0/24"));
  assert.ok(ipInCidr("20.125.66.95", "20.125.66.80/28"));
  assert.ok(!ipInCidr("20.125.66.96", "20.125.66.80/28"));
  assert.ok(ipInCidr("203.0.113.7", "203.0.113.7/32"));
  assert.ok(!ipInCidr("203.0.113.8", "203.0.113.7/32"));
  assert.ok(ipInCidr("8.8.8.8", "0.0.0.0/0"));
  assert.ok(ipInCidr("10.1.2.3", "10.1.2.99/24"), "ホスト部が 0 でない CIDR はネットワークに丸める");
});

test("CIDR: IPv6 の境界値・省略表記・IPv4 射影アドレス", () => {
  assert.ok(ipInCidr("2001:db8::", "2001:db8::/32"));
  assert.ok(ipInCidr("2001:db8:ffff:ffff:ffff:ffff:ffff:ffff", "2001:db8::/32"));
  assert.ok(!ipInCidr("2001:db9::", "2001:db8::/32"));
  assert.ok(!ipInCidr("2001:db7:ffff:ffff:ffff:ffff:ffff:ffff", "2001:db8::/32"));
  assert.ok(ipInCidr("2001:4860:4801:10::1", "2001:4860:4801:10::/64"));
  assert.ok(!ipInCidr("2001:4860:4801:11::1", "2001:4860:4801:10::/64"));
  assert.ok(ipInCidr("2001:0db8:0000:0000:0000:0000:0000:0001", "2001:db8::1/128"));
  assert.ok(!ipInCidr("2001:db8::2", "2001:db8::1/128"));
  assert.ok(ipInCidr("2600:1f28:365:80ff:ffff:ffff:ffff:ffff", "2600:1f28:365:8000::/56"));
  assert.ok(!ipInCidr("2600:1f28:365:8100::", "2600:1f28:365:8000::/56"));
  assert.ok(ipInCidr("::1", "::1/128"));
  assert.ok(ipInCidr("::ffff:192.0.2.10", "192.0.2.0/24"), "IPv4 射影アドレスは IPv4 として照合");
  assert.ok(!ipInCidr("192.0.2.10", "2001:db8::/32"), "v4 と v6 は混ぜない");
  assert.ok(ipInCidr("[2001:db8::5]", "2001:db8::/32"));
  assert.ok(ipInCidr("fe80::1%eth0", "fe80::/10"));
});

test("CIDR: 不正な IP は null、不正な CIDR は例外", () => {
  for (const s of ["256.1.1.1", "1.2.3", "1.2.3.4.5", "01.2.3.x", "2001:db8:::1", "gggg::1", "1:2:3:4:5:6:7:8:9", "1::2::3", "", null])
    assert.equal(parseIp(s), null, String(s));
  for (const c of ["1.2.3.4/33", "::/129", "1.2.3.4", "1.2.3.4/", "2001:db8::/a", "1.2.3.4/24/1", "::ffff:1.2.3.4/120"]) assert.throws(() => parseCidr(c), c);
  assert.equal(parseIp("1:2:3:4:5:6:7:8").v, 6);
  assert.equal(parseIp("::").n, 0n);
});

test("verifyBot: 範囲内は verified、範囲外・IP なしは unverified、範囲が無ければ unknown", () => {
  const gpt = detectBot(UA.gptbot);
  assert.equal(verifyBot(gpt, "192.0.2.44", RANGES), "verified");
  assert.equal(verifyBot(gpt, "2001:db8:10:1::9", RANGES), "verified");
  assert.equal(verifyBot(gpt, "203.0.113.9", RANGES), "unverified");
  assert.equal(verifyBot(gpt, null, RANGES), "unverified");
  assert.equal(verifyBot(detectBot("meta-externalagent/1.1"), "192.0.2.44", RANGES), "unknown");
  assert.equal(verifyBot(detectBot("PerplexityBot/1.0"), "192.0.2.44", RANGES), "unknown", "スナップショットに無い取得元");
  assert.equal(verifyBot(null, "192.0.2.44", RANGES), "none");
  assert.ok(ipInRanges("198.51.100.127", RANGES.sets.anthropic.prefixes));
  assert.ok(!ipInRanges("198.51.100.128", RANGES.sets.anthropic.prefixes));
});

test("checkRanges: sets の値がオブジェクトでなければエラー（例外にしない）", () => {
  assert.match(checkRanges({ fetchedAt: "2026-12-04", sets: { anthropic: null } }).errors.join(), /オブジェクトではありません/);
  assert.deepEqual(checkRanges(null).errors, ["sets がありません"]);
});

test("同梱の crawl-ranges.json: 形式が正しく、判定表の取得元がそろっている", () => {
  const { errors, warnings } = checkRanges(SNAPSHOT, { now: new Date(`${SNAPSHOT.fetchedAt}T00:00:00Z`) });
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings, []);
  assert.equal(verifyBot(detectBot(UA.claudeBot), "216.73.216.1", SNAPSHOT), "verified");
});

// ---- パスの判定 ----
test("suspicious / disallowed / ignore のパスの判定", () => {
  for (const p of ["/.env", "/.env.local", "/api/.env", "/.git/config", "/WP-ADMIN/", "/blog/wp-login.php", "/.aws/credentials"]) assert.ok(isSuspicious(CONFIG, p), p);
  for (const p of ["/", "/.envoy", "/.github/x", "/environment", "/about"]) assert.ok(!isSuspicious(CONFIG, p), p);
  assert.ok(isDisallowed(CONFIG, "/api/users"));
  assert.ok(!isDisallowed(CONFIG, "/apis"));
  assert.ok(isIgnored(CONFIG, "/favicon.ico"));
  assert.ok(!isIgnored(CONFIG, "/favicon.ico.bak"));
});

test("buildRecord: ボットは IP・国つきで記録、ブラウザ UA の suspicious も記録、クエリは残さない", () => {
  const now = new Date("2026-12-04T01:02:03Z");
  const bot = buildRecord(CONFIG, { method: "get", path: "/api/x", ua: UA.gptbot, ip: "203.0.113.9", country: "US", status: 200 }, RANGES, now);
  assert.deepEqual(bot, {
    ts: "2026-12-04T01:02:03.000Z",
    site: "test-app",
    path: "/api/x",
    method: "GET",
    status: 200,
    bot: "GPTBot",
    category: "training",
    verify: "unverified",
    disallowed: 1,
    suspicious: 0,
    ip: "203.0.113.9",
    country: "US",
  });
  const scan = buildRecord(CONFIG, { path: "/.env", ua: UA.chrome, ip: "203.0.113.50", status: 404 }, RANGES, now);
  assert.equal(scan.bot, null);
  assert.equal(scan.category, "human");
  assert.equal(scan.verify, "none");
  assert.equal(scan.suspicious, 1);
  assert.equal(scan.disallowed, 0);
  assert.equal(scan.ip, "203.0.113.50");
  assert.equal(buildRecord(CONFIG, { path: "/__crawl", ua: UA.gptbot }, RANGES), null, "ダッシュボードは記録しない");
  assert.equal(buildRecord(CONFIG, { path: "/favicon.ico", ua: UA.gptbot }, RANGES), null, "ignorePaths は記録しない");
});

// ---- withCrawlLog ----
test("withCrawlLog: 応答の本文・ステータス・ヘッダーは変わらず、記録は waitUntil に渡る", async () => {
  const original = new Response("こんにちは", { status: 203, headers: { "content-type": "text/plain; charset=utf-8", "x-app": "1", "set-cookie": "a=b" } });
  const mem = memoryStore();
  const fetch = withCrawlLog(CONFIG, async () => original, { ranges: RANGES, store: mem.store });
  const ctx = ctxSpy();
  const res = await fetch(req("/about?token=secret", { ua: UA.gptbot, ip: "192.0.2.5" }), {}, ctx);
  assert.equal(res, original, "同じ Response をそのまま返す");
  assert.equal(res.status, 203);
  assert.equal(res.headers.get("x-app"), "1");
  assert.equal(res.headers.get("set-cookie"), "a=b");
  assert.equal(await res.text(), "こんにちは");
  assert.equal(ctx.tasks.length, 1);
  await ctx.settle();
  assert.equal(mem.rows.length, 1);
  assert.equal(mem.rows[0].path, "/about");
  assert.equal(mem.rows[0].verify, "verified");
  assert.equal(mem.rows[0].status, 203);
  assert.equal(mem.rows[0].country, "JP");
});

test("withCrawlLog: 人間のアクセスは何も記録しない（waitUntil も呼ばない）", async () => {
  const mem = memoryStore();
  const fetch = withCrawlLog(CONFIG, () => new Response("ok"), { ranges: RANGES, store: mem.store });
  const ctx = ctxSpy();
  for (const ua of [UA.chrome, UA.iphone, UA.android]) await fetch(req("/", { ua }), {}, ctx);
  assert.equal(ctx.tasks.length, 0);
  assert.equal(mem.rows.length, 0);
});

test("withCrawlLog: 記録が例外を投げても応答は正常（console.error のみ）", async (t) => {
  const errors = t.mock.method(console, "error", () => {});
  const ctx = ctxSpy();
  const throwing = () => ({ kind: "x", write: async () => { throw new Error("D1 が落ちた"); }, summary: null, purge: async () => 0 });
  const fetch = withCrawlLog(CONFIG, () => new Response("ok", { status: 200 }), { ranges: RANGES, store: throwing });
  const res = await fetch(req("/", { ua: UA.gptbot }), {}, ctx);
  assert.equal(res.status, 200);
  assert.equal(await res.text(), "ok");
  await ctx.settle();
  assert.equal(errors.mock.callCount(), 1);

  // 保存先の用意で同期的に例外が出ても同じ
  const fetch2 = withCrawlLog(CONFIG, () => new Response("ok2"), { ranges: RANGES, store: () => { throw new Error("binding がおかしい"); } });
  const ctx2 = ctxSpy();
  const res2 = await fetch2(req("/", { ua: UA.gptbot }), {}, ctx2);
  assert.equal(await res2.text(), "ok2");
  await ctx2.settle();
  assert.equal(errors.mock.callCount(), 2);
});

test("withCrawlLog: ハンドラーの例外はそのまま投げ、suspicious は 500 として記録する", async () => {
  const mem = memoryStore();
  const boom = new Error("アプリのバグ");
  const fetch = withCrawlLog(CONFIG, () => { throw boom; }, { ranges: RANGES, store: mem.store });
  const ctx = ctxSpy();
  await assert.rejects(fetch(req("/.env"), {}, ctx), (e) => e === boom);
  await ctx.settle();
  assert.equal(mem.rows[0].status, 500);
  assert.equal(mem.rows[0].suspicious, 1);
});

test("withCrawlLog: ctx が無くても落ちない・設定エラーは包む時点で投げる", async () => {
  const mem = memoryStore();
  const fetch = withCrawlLog(CONFIG, () => new Response("ok"), { ranges: RANGES, store: mem.store });
  assert.equal((await fetch(req("/", { ua: UA.gptbot }), {})).status, 200);
  assert.throws(() => withCrawlLog({ siteId: "" }, () => new Response()), /crawl\.config\.json/);
});

test("withGeo と重ねる: /llms.txt を読んだボットが記録される", async () => {
  // geo-kit の withGeo の簡易スタブ（/llms.txt などを返し、ほかは元のハンドラーへ）
  const withGeo = (_config, handler) => async (request, env, ctx) => {
    const { pathname } = new URL(request.url);
    if (pathname === "/llms.txt") return new Response("# app\n", { headers: { "content-type": "text/plain; charset=utf-8" } });
    return handler(request, env, ctx);
  };
  const mem = memoryStore();
  const fetch = withCrawlLog(CONFIG, withGeo({}, () => new Response("app")), { ranges: RANGES, store: mem.store });
  const ctx = ctxSpy();
  const res = await fetch(req("/llms.txt", { ua: UA.claudeUser, ip: "198.51.100.3" }), {}, ctx);
  assert.equal(await res.text(), "# app\n");
  await ctx.settle();
  assert.equal(mem.rows.length, 1);
  assert.equal(mem.rows[0].path, "/llms.txt");
  assert.equal(mem.rows[0].bot, "Claude-User");
  assert.equal(mem.rows[0].category, "user");
  assert.equal(mem.rows[0].verify, "verified");
});

// ---- ダッシュボード ----
test("ダッシュボード: 認証なし 401・誤パスワード 401・未設定 404・正しい認証で 200 と noindex", async () => {
  let handled = 0;
  const fetch = withCrawlLog(CONFIG, () => (handled++, new Response("app")), { ranges: RANGES, store: () => createConsoleStore() });
  const env = { CRAWL_TOKEN: TOKEN };

  const none = await fetch(req("/__crawl"), env, ctxSpy());
  assert.equal(none.status, 401);
  assert.match(none.headers.get("www-authenticate"), /^Basic /);
  assert.equal(none.headers.get("cache-control"), "no-store");

  const wrong = await fetch(req("/__crawl", { auth: basic("crawl", TOKEN + "x") }), env, ctxSpy());
  assert.equal(wrong.status, 401);
  const garbage = await fetch(req("/__crawl", { auth: "Basic !!!" }), env, ctxSpy());
  assert.equal(garbage.status, 401);

  const unset = await fetch(req("/__crawl", { auth: basic("crawl", TOKEN) }), {}, ctxSpy());
  assert.equal(unset.status, 404);
  assert.equal(unset.headers.get("x-robots-tag"), "noindex, nofollow");

  const ok = await fetch(req("/__crawl", { auth: basic("crawl", TOKEN) }), env, ctxSpy());
  assert.equal(ok.status, 200);
  assert.match(ok.headers.get("content-type"), /text\/html/);
  assert.match(ok.headers.get("x-robots-tag"), /noindex/);
  assert.equal(ok.headers.get("cache-control"), "no-store");
  assert.match(await ok.text(), /保存先（D1）がない/);

  const slash = await fetch(req("/__crawl/", { auth: basic("any-user", TOKEN) }), env, ctxSpy());
  assert.equal(slash.status, 200, "ユーザー名は問わない・末尾スラッシュも同じ");
  assert.equal(handled, 0, "ダッシュボードのリクエストはハンドラーに渡さない");
});

test("ダッシュボード: 短すぎる CRAWL_TOKEN は無効（404）", async (t) => {
  t.mock.method(console, "error", () => {});
  const fetch = withCrawlLog(CONFIG, () => new Response("app"), { ranges: RANGES, store: () => createConsoleStore() });
  const res = await fetch(req("/__crawl", { auth: basic("u", "short") }), { CRAWL_TOKEN: "short" }, ctxSpy());
  assert.equal(res.status, 404);
});

test("basicPassword / safeEqual", async () => {
  assert.equal(basicPassword(basic("u", "p:a:ss")), "p:a:ss");
  assert.equal(basicPassword(basic("u", "日本語")), "日本語");
  assert.equal(basicPassword("Bearer x"), null);
  assert.equal(basicPassword(null), null);
  assert.equal(basicPassword("Basic " + btoa("nocolon")), null);
  assert.equal(await safeEqual("abc", "abc"), true);
  assert.equal(await safeEqual("abc", "abd"), false);
  assert.equal(await safeEqual("abc", "abcd"), false);
  assert.equal(await safeEqual("", ""), true);
});

test("renderDashboard: 外から来た文字列（パス・ボット名）はエスケープする", () => {
  const f = parseFilters(CONFIG, new URLSearchParams("days=7"), new Date("2026-12-04T00:00:00Z"));
  const row = { ts: "2026-12-04T00:00:00Z", site: "test-app", path: '/"><script>alert(1)</script>', method: "GET", status: 404, bot: "<b>x</b>", category: "other-bot", verify: "unknown", ip: "203.0.113.1", country: "JP" };
  const summary = shapeSummary(f, { categories: [{ category: "other-bot", n: 1 }], suspicious: [row], bots: [{ bot: "<b>x</b>", category: "other-bot", verify: "unknown", n: 1 }] });
  const html = renderDashboard(CONFIG, summary, f);
  assert.ok(!html.includes("<script>alert"), "script がそのまま入っている");
  assert.ok(!html.includes("<b>x</b>"));
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /name="viewport"/);
});

test("parseFilters: 期間・サイト・カテゴリは決まった値だけ受け付ける", () => {
  const now = new Date("2026-12-04T03:00:00Z"); // 日本時間 12:00
  const f = parseFilters(CONFIG, new URLSearchParams("days=7&site=other-app&category=user"), now);
  assert.equal(f.days, 7);
  assert.equal(f.site, "other-app");
  assert.equal(f.category, "user");
  assert.equal(f.since, "2026-11-27T15:00:00.000Z", "日本時間 11/28 0:00 から");
  const bad = parseFilters(CONFIG, new URLSearchParams("days=99999&site=';drop&category=x"), now);
  assert.equal(bad.days, 90, "retentionDays を超えない");
  assert.equal(bad.site, "test-app");
  assert.equal(bad.category, "");
  assert.equal(parseFilters(CONFIG, new URLSearchParams("site=*"), now).site, "*");
  const y = yesterdayFilters(CONFIG, now);
  assert.equal(y.label, "2026-12-03");
  assert.equal(y.since, "2026-12-02T15:00:00.000Z");
  assert.equal(y.until, "2026-12-03T15:00:00.000Z");
});

// ---- D1 アダプター ----
test("D1: INSERT・集計クエリ・JSON のダッシュボード", { skip: !sqlite && "node:sqlite がない" }, async () => {
  const db = fakeD1();
  const env = { CRAWL_DB: db, CRAWL_TOKEN: TOKEN };
  let clock = new Date("2026-12-03T16:30:00Z"); // 日本時間 12/04 01:30
  const fetch = withCrawlLog(CONFIG, () => new Response("ok"), { ranges: RANGES, now: () => clock });
  const send = async (path, opts) => {
    const ctx = ctxSpy();
    await fetch(req(path, opts), env, ctx);
    await ctx.settle();
  };
  await send("/", { ua: UA.gptbot, ip: "192.0.2.1" });
  await send("/llms.txt", { ua: UA.gptbot, ip: "203.0.113.9" });
  await send("/api/secret", { ua: UA.claudeUser, ip: "198.51.100.1" });
  await send("/.env", { ua: UA.chrome, ip: "203.0.113.66" });
  await send("/", { ua: UA.chrome }); // 人間 → 記録されない
  clock = new Date("2026-12-04T02:00:00Z");
  await send("/robots.txt", { ua: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", ip: "66.249.66.1" });

  const all = db.raw.prepare("SELECT * FROM crawl_log ORDER BY id").all();
  assert.equal(all.length, 5);
  assert.ok(all.every((r) => r.site === "test-app"));
  assert.equal(all.filter((r) => r.ip === "203.0.113.9" && r.bot === null).length, 0);

  const store = resolveStore(CONFIG, env);
  assert.equal(store.kind, "d1");
  const f = parseFilters(CONFIG, new URLSearchParams("days=7"), clock);
  const s = await store.summary(CONFIG, f);
  assert.equal(s.total, 5);
  assert.deepEqual(s.daily, [{ day: "2026-12-04", count: 5 }], "日本時間で日付を区切る");
  assert.deepEqual(s.categories, { training: 2, user: 1, human: 1, "search-engine": 1 });
  const gpt = s.bots.find((b) => b.bot === "GPTBot");
  assert.deepEqual([gpt.count, gpt.verified, gpt.unverified], [2, 1, 1]);
  assert.deepEqual(s.files.map((x) => `${x.path} ${x.bot}`).sort(), ["/llms.txt GPTBot", "/robots.txt Googlebot"]);
  assert.equal(s.unverified.length, 1);
  assert.equal(s.disallowed[0].path, "/api/secret");
  assert.equal(s.suspicious[0].path, "/.env");
  assert.equal(s.userPaths[0].bot, "Claude-User");
  assert.ok(!s.paths.some((p) => p.path === "/.env"), "よく読まれたパスに suspicious は入れない");
  assert.deepEqual(s.sites, ["test-app"]);

  const onlyUser = await store.summary(CONFIG, parseFilters(CONFIG, new URLSearchParams("days=7&category=user"), clock));
  assert.equal(onlyUser.total, 1);

  const res = await fetch(req("/__crawl?format=json&days=7", { auth: basic("crawl", TOKEN) }), env, ctxSpy());
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /application\/json/);
  assert.equal(res.headers.get("x-robots-tag"), "noindex, nofollow");
  const json = await res.json();
  assert.equal(json.total, 5);
  const html = await (await fetch(req("/__crawl", { auth: basic("crawl", TOKEN) }), env, ctxSpy())).text();
  assert.match(html, /GPTBot/);
  assert.match(html, /\/llms\.txt/);
});

test("D1: 保持期間の削除は自分の siteId の古い行だけ", { skip: !sqlite && "node:sqlite がない" }, async () => {
  const db = fakeD1();
  const ins = db.raw.prepare("INSERT INTO crawl_log (ts, site, path, method, status, bot, category, verify) VALUES (?, ?, '/', 'GET', 200, 'GPTBot', 'training', 'unknown')");
  ins.run("2026-08-01T00:00:00.000Z", "test-app"); // 古い
  ins.run("2026-09-05T23:59:59.000Z", "test-app"); // 古い（境界の直前）
  ins.run("2026-09-06T00:00:00.000Z", "test-app"); // ちょうど 90 日前 → 残す
  ins.run("2026-12-01T00:00:00.000Z", "test-app");
  ins.run("2026-08-01T00:00:00.000Z", "other-app"); // ほかのアプリ → 残す
  const now = new Date("2026-12-05T00:00:00.000Z");
  const r = await runCrawlMaintenance(CONFIG, { CRAWL_DB: db }, { now: () => now });
  assert.equal(r.purged, 2);
  const left = db.raw.prepare("SELECT site, ts FROM crawl_log ORDER BY ts").all().map((x) => `${x.site} ${x.ts.slice(0, 10)}`);
  assert.deepEqual(left, ["other-app 2026-08-01", "test-app 2026-09-06", "test-app 2026-12-01"]);
});

test("D1: 削除は件数を区切って繰り返す", async () => {
  const calls = [];
  const db = {
    prepare: (sql) => ({ bind: (...p) => ({ run: async () => (calls.push(p), { meta: { changes: calls.length < 3 ? p[2] : 7 } }) }) }),
  };
  const n = await createD1Store(db).purge("test-app", "2026-01-01T00:00:00.000Z");
  assert.equal(calls.length, 3);
  assert.equal(n, 5000 * 2 + 7);
});

// ---- 定期処理 ----
test("scheduled: config.cron と違う cron では動かない・同じなら削除と Discord", { skip: !sqlite && "node:sqlite がない" }, async (t) => {
  t.mock.method(console, "error", () => {});
  const db = fakeD1();
  const now = new Date("2026-12-04T18:17:00Z");
  db.raw
    .prepare("INSERT INTO crawl_log (ts, site, path, method, status, bot, category, verify, suspicious) VALUES (?, 'test-app', ?, 'GET', 200, ?, ?, ?, ?)")
    .run("2026-12-04T01:00:00.000Z", "/llms.txt", "GPTBot", "training", "verified", 0);
  db.raw
    .prepare("INSERT INTO crawl_log (ts, site, path, method, status, bot, category, verify, suspicious) VALUES (?, 'test-app', ?, 'GET', 404, NULL, 'human', 'none', 1)")
    .run("2026-12-04T02:00:00.000Z", "/@everyone/.env");
  const sent = [];
  const fakeFetch = async (url, init) => (sent.push({ url, body: JSON.parse(init.body) }), new Response("", { status: 204 }));
  const env = { CRAWL_DB: db, CRAWL_DISCORD_WEBHOOK: "https://discord.com/api/webhooks/123/abc-DEF_1" };
  const scheduled = withCrawlScheduled(CONFIG, null, { now: () => now, fetch: fakeFetch });

  const ctx = ctxSpy();
  await scheduled({ cron: "0 0 * * *" }, env, ctx);
  assert.equal(ctx.tasks.length, 0, "ほかの cron では動かない");

  await scheduled({ cron: CONFIG.cron }, env, ctx);
  await ctx.settle();
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].body.allowed_mentions, { parse: [] });
  assert.match(sent[0].body.content, /2026-12-04/);
  assert.match(sent[0].body.content, /合計 2 件/);
  assert.match(sent[0].body.content, /\/llms\.txt 1/);
  assert.ok(!sent[0].body.content.includes("@everyone"), "パスは送らない");

  // Discord 以外の URL には送らない
  const r = await runCrawlMaintenance(CONFIG, { ...env, CRAWL_DISCORD_WEBHOOK: "https://evil.example/api/webhooks/1/x" }, { now: () => now, fetch: fakeFetch });
  assert.equal(r.notified, false);
  assert.equal(sent.length, 1);
});

test("buildDigest: 2000 字を超えない", () => {
  const f = yesterdayFilters(CONFIG, new Date("2026-12-04T00:00:00Z"));
  const bots = Array.from({ length: 300 }, (_, i) => ({ bot: `Bot${i}`.repeat(5), category: "other-bot", verify: "unknown", n: 1 }));
  const text = buildDigest(CONFIG, shapeSummary(f, { bots, categories: [{ category: "other-bot", n: 300 }] }), f.label);
  assert.ok(text.length <= 2000);
});

// ---- 設定 ----
test("checkConfig: サンプル設定は siteId の警告、不正な値はエラー", () => {
  const sample = checkConfig(SAMPLE);
  assert.deepEqual(sample.errors, []);
  assert.ok(sample.warnings.some((w) => w.startsWith("siteId")));
  assert.deepEqual(checkConfig(CONFIG), { errors: [], warnings: [] });
  const { errors } = checkConfig({ siteId: "a b", retentionDays: 0, dashboard: { path: "/" }, suspiciousPaths: ["env"], storage: { binding: "1x" } });
  assert.equal(errors.length, 5, errors.join("\n"));
});

// ---- crawl-ranges.mjs ----
test("crawl-ranges --check: ネットワークなしで同梱のスナップショットを検証する", () => {
  const r = spawnSync(process.execPath, [RANGES_CLI, "--check"], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /✔/);
});

test("crawl-ranges --check: 不正なスナップショットは終了コード 1", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "crawl-kit-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const bad = join(dir, "bad.json");
  writeFileSync(bad, JSON.stringify({ fetchedAt: "2026-12-04", sets: { "openai-gptbot": { url: "http://x", fetchedAt: "2026-12-04", prefixes: ["1.2.3.4/33"] } } }));
  const r = spawnSync(process.execPath, [RANGES_CLI, bad, "--check"], { encoding: "utf8" });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /url は https/);
  assert.match(r.stderr, /不正な CIDR/);
  const missing = spawnSync(process.execPath, [RANGES_CLI, join(dir, "none.json"), "--check"], { encoding: "utf8" });
  assert.equal(missing.status, 1);
  const unknown = spawnSync(process.execPath, [RANGES_CLI, "--nope"], { encoding: "utf8" });
  assert.equal(unknown.status, 1);
});

test("crawl-ranges: 取得に失敗した分は前回の分を残し、終了コード 1", async (t) => {
  t.mock.method(console, "log", () => {});
  t.mock.method(console, "warn", () => {});
  const fakeFetch = async (url) =>
    url.includes("gptbot")
      ? new Response("down", { status: 503 })
      : new Response(JSON.stringify({ creationTime: "2026-12-01T00:00:00", prefixes: [{ ipv4Prefix: "192.0.2.0/24" }, { ipv6Prefix: "2001:db8::/32" }, { ipv4Prefix: "192.0.2.0/24" }] }));
  const { snapshot, failed } = await fetchAll(RANGES, { fetch: fakeFetch });
  assert.equal(failed.length, 1);
  assert.deepEqual(snapshot.sets["openai-gptbot"], RANGES.sets["openai-gptbot"], "前回の分が残る");
  assert.deepEqual(snapshot.sets.anthropic.prefixes, ["192.0.2.0/24", "2001:db8::/32"], "重複は除く");
  assert.equal(Object.keys(snapshot.sets).length, Object.keys(RANGE_SOURCES).length);

  const dir = mkdtempSync(join(tmpdir(), "crawl-kit-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "ranges.json");
  writeFileSync(file, JSON.stringify(RANGES));
  assert.equal(await rangesMain([file], { fetch: fakeFetch }), 1);
  const written = JSON.parse(readFileSync(file, "utf8"));
  assert.deepEqual(checkRanges(written).errors, []);
  assert.throws(() => extractPrefixes({ prefixes: [{ ipv4Prefix: "999.0.0.0/8" }] }), /CIDR/);
});

// ---- 版 ----
test("VERSION: crawl-lib / crawl-worker / crawl-ranges / package.json で同じ", () => {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.match(VERSION, /^\d+\.\d+\.\d+$/);
  assert.equal(WORKER_VERSION, VERSION);
  assert.equal(RANGES_VERSION, VERSION);
  assert.equal(pkg.version, VERSION);
  const r = spawnSync(process.execPath, [RANGES_CLI, "--version"], { encoding: "utf8" });
  assert.equal(r.stdout.trim(), VERSION);
});
