// Crawl Kit — 判定・検証・集計・ダッシュボード HTML（Node / Cloudflare Workers 共通・依存なし・副作用なし）
// 版の番号。組み込み先のテストで照合すると、コピー元（kit 本体）とのずれに気づける
export const VERSION = "0.5.0";

// ---- カテゴリ ----
// training      … 学習用のクローラー
// search        … AI 検索の索引用クローラー
// user          … 利用者の依頼でその場でページを取得する（AI 経由でアプリを調べた形跡）
// search-engine … 従来の検索エンジン
// other-bot     … その他のボット・ツール（curl など）
// human         … ブラウザ（記録しない。suspicious のときだけ記録する）
export const CATEGORIES = ["training", "search", "user", "search-engine", "other-bot", "human"];
export const CATEGORY_LABELS = {
  training: "学習用",
  search: "AI 検索",
  user: "利用者の依頼",
  "search-engine": "検索エンジン",
  "other-bot": "その他のボット",
  human: "ブラウザ UA",
};
// verified … 名乗りどおりの会社の IP 範囲から来た
// unverified … 名乗っているが IP が公開範囲の外（偽装の可能性）
// unknown … その会社が IP 範囲を公開していない（または kit が取得していない）ので確かめられない
// none … ボットを名乗っていない（suspicious の記録）
export const VERIFY_LABELS = { verified: "確認済み", unverified: "範囲外", unknown: "範囲非公開", none: "—" };

// ---- IP 範囲の取得元（crawl-ranges.mjs が取得して crawl-ranges.json に書き出す） ----
// doc は、その URL が案内されている公式ページ。確認日はすべて 2026-12-04
export const RANGE_SOURCES = {
  "openai-gptbot": { url: "https://openai.com/gptbot.json", doc: "https://developers.openai.com/api/docs/bots" },
  "openai-searchbot": { url: "https://openai.com/searchbot.json", doc: "https://developers.openai.com/api/docs/bots" },
  "openai-chatgpt-user": { url: "https://openai.com/chatgpt-user.json", doc: "https://developers.openai.com/api/docs/bots" },
  "openai-adsbot": { url: "https://openai.com/adsbot.json", doc: "https://developers.openai.com/api/docs/bots" },
  // Anthropic は 3 つのボットで 1 つの一覧
  anthropic: {
    url: "https://claude.com/crawling/bots.json",
    doc: "https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler",
  },
  "perplexity-bot": { url: "https://www.perplexity.ai/perplexitybot.json", doc: "https://docs.perplexity.ai/guides/bots" },
  "perplexity-user": { url: "https://www.perplexity.ai/perplexity-user.json", doc: "https://docs.perplexity.ai/guides/bots" },
  "mistral-index": { url: "https://mistral.ai/mistralai-index-ips.json", doc: "https://docs.mistral.ai/robots" },
  "mistral-user": { url: "https://mistral.ai/mistralai-user-ips.json", doc: "https://docs.mistral.ai/robots" },
  commoncrawl: { url: "https://index.commoncrawl.org/ccbot.json", doc: "https://commoncrawl.org/ccbot" },
  duckassistbot: { url: "https://duckduckgo.com/duckassistbot.json", doc: "https://duckduckgo.com/duckduckgo-help-pages/results/duckassistbot" },
  apple: { url: "https://search.developer.apple.com/applebot.json", doc: "https://support.apple.com/en-us/119829" },
  "google-common": {
    url: "https://developers.google.com/static/crawling/ipranges/common-crawlers.json",
    doc: "https://developers.google.com/search/docs/crawling-indexing/google-common-crawlers",
  },
  "google-special": {
    url: "https://developers.google.com/static/crawling/ipranges/special-crawlers.json",
    doc: "https://developers.google.com/search/docs/crawling-indexing/google-special-case-crawlers",
  },
  "google-agents": {
    url: "https://developers.google.com/static/crawling/ipranges/user-triggered-agents.json",
    doc: "https://developers.google.com/search/docs/crawling-indexing/google-user-triggered-fetchers",
  },
  bing: { url: "https://www.bing.com/toolbox/bingbot.json", doc: "https://www.bing.com/webmasters/help/how-to-verify-bingbot-3905dc26" },
};

// ---- 判定表 ----
// 各社の公式ドキュメントに載っている UA の名前だけを入れる（推測では足さない）。上から順に照合し、最初に一致したものを使う。
// tokens … UA に含まれる名前（大文字小文字は区別しない。前後が英数字・ハイフンでない位置だけ一致）
// ranges … RANGE_SOURCES のキー。null はその会社が機械可読な IP 範囲を公開していない（＝ unknown）
//
// 入れていないもの:
// - Google-Extended / Applebot-Extended … robots.txt 用の名前で、UA としては来ない（Googlebot / Applebot で来る）
// - Bytespider … 公式ドキュメントを確認できなかった（2026-12-04）
export const BOTS = [
  // OpenAI — https://developers.openai.com/api/docs/bots（確認日 2026-12-04）
  { name: "GPTBot", operator: "OpenAI", category: "training", ranges: "openai-gptbot" },
  { name: "OAI-SearchBot", operator: "OpenAI", category: "search", ranges: "openai-searchbot" },
  { name: "ChatGPT-User", operator: "OpenAI", category: "user", ranges: "openai-chatgpt-user" },
  { name: "OAI-AdsBot", operator: "OpenAI", category: "other-bot", ranges: "openai-adsbot" }, // 広告として出されたページの安全確認
  // Anthropic — https://support.claude.com/en/articles/8896518（確認日 2026-12-04）
  { name: "ClaudeBot", operator: "Anthropic", category: "training", ranges: "anthropic" },
  { name: "Claude-SearchBot", operator: "Anthropic", category: "search", ranges: "anthropic" },
  { name: "Claude-User", operator: "Anthropic", category: "user", ranges: "anthropic" },
  // Perplexity — https://docs.perplexity.ai/guides/bots（確認日 2026-12-04）
  { name: "PerplexityBot", operator: "Perplexity", category: "search", ranges: "perplexity-bot" },
  { name: "Perplexity-User", operator: "Perplexity", category: "user", ranges: "perplexity-user" },
  // Mistral — https://docs.mistral.ai/robots（確認日 2026-12-04）。Index は「学習には使わない」と明記
  { name: "MistralAI-Index", operator: "Mistral", category: "search", ranges: "mistral-index" },
  { name: "MistralAI-User", operator: "Mistral", category: "user", ranges: "mistral-user" },
  // Meta — https://developers.facebook.com/docs/sharing/webmasters/web-crawlers（確認日 2026-12-04）。IP 範囲の JSON は無い
  { name: "meta-externalagent", operator: "Meta", category: "training", ranges: null }, // 「基盤 AI モデルの学習や…」
  { name: "Meta-WebIndexer", operator: "Meta", category: "search", ranges: null }, // AI 検索の結果の質の向上
  { name: "meta-externalfetcher", operator: "Meta", category: "user", ranges: null }, // 利用者の依頼で個別のリンクを取得
  { name: "meta-externalads", operator: "Meta", category: "other-bot", ranges: null },
  { name: "facebookexternalhit", operator: "Meta", category: "other-bot", ranges: null }, // 共有されたリンクのプレビュー
  // Amazon — https://developer.amazon.com/amazonbot（確認日 2026-12-04）。IP は HTML のページでのみ公開（kit は取得しない）
  { name: "Amazonbot", operator: "Amazon", category: "training", ranges: null }, // 「Amazon の AI モデルの学習に使われることがある」
  { name: "Amzn-SearchBot", operator: "Amazon", category: "search", ranges: null },
  { name: "Amzn-User", operator: "Amazon", category: "user", ranges: null },
  // Common Crawl — https://commoncrawl.org/ccbot（確認日 2026-12-04）
  // 公式は「誰でも使える公開データセット」とだけ書いている。データセットが AI の学習に広く使われるため、kit の判断で training に入れる
  { name: "CCBot", operator: "Common Crawl", category: "training", ranges: "commoncrawl" },
  // DuckDuckGo — https://duckduckgo.com/duckduckgo-help-pages/results/duckassistbot（確認日 2026-12-04）
  // 「AI による回答のためにその場でページを取得する」ので user に入れる
  { name: "DuckAssistBot", operator: "DuckDuckGo", category: "user", ranges: "duckassistbot" },
  // Google — https://developers.google.com/search/docs/crawling-indexing/（確認日 2026-12-04）
  // AI Overviews は通常の Googlebot で来るので、ここでは区別できない（README 参照）
  { name: "Google-Agent", operator: "Google", category: "user", ranges: "google-agents" }, // google-user-triggered-fetchers
  { name: "Googlebot", tokens: ["Googlebot", "Googlebot-Image", "Googlebot-Video"], operator: "Google", category: "search-engine", ranges: "google-common" },
  { name: "GoogleOther", tokens: ["GoogleOther", "GoogleOther-Image", "GoogleOther-Video"], operator: "Google", category: "other-bot", ranges: "google-common" },
  { name: "Google-CloudVertexBot", operator: "Google", category: "other-bot", ranges: "google-common" },
  { name: "Google-InspectionTool", operator: "Google", category: "other-bot", ranges: "google-common" },
  { name: "Storebot-Google", operator: "Google", category: "other-bot", ranges: "google-special" }, // google-special-case-crawlers
  // Microsoft — https://www.bing.com/webmasters/help/which-crawlers-does-bing-use-8c184ec0（確認日 2026-12-04）
  // BingPreview は bingbot と同じ UA で来る。bingbot.json は「Bingbot の IP」の一覧なので、ほかのボットには使わない
  { name: "bingbot", operator: "Microsoft", category: "search-engine", ranges: "bing" },
  { name: "adidxbot", operator: "Microsoft", category: "other-bot", ranges: null },
  { name: "MicrosoftPreview", operator: "Microsoft", category: "other-bot", ranges: null },
  { name: "BingVideoPreview", operator: "Microsoft", category: "other-bot", ranges: null },
  // Apple — https://support.apple.com/en-us/119829（確認日 2026-12-04）。Spotlight・Siri・Safari の検索に使う
  { name: "Applebot", operator: "Apple", category: "search-engine", ranges: "apple" },
];

// 表に無いボット・ツール（other-bot）。名前は UA から取り出す
const TOOLS = [
  ["curl", /\bcurl\//i],
  ["Wget", /\bwget\//i],
  ["python-requests", /\bpython-requests\//i],
  ["python-httpx", /\bpython-httpx\//i],
  ["aiohttp", /\baiohttp\//i],
  ["python-urllib", /\bpython-urllib\//i],
  ["Go-http-client", /\bgo-http-client\//i],
  ["axios", /\baxios\//i],
  ["node-fetch", /\bnode-fetch\b/i],
  ["undici", /\bundici\b/i],
  ["okhttp", /\bokhttp\//i],
  ["Java", /\bjava\/\d/i],
  ["libwww-perl", /\blibwww-perl\//i],
  ["Scrapy", /\bscrapy\//i],
  ["HeadlessChrome", /\bheadlesschrome\//i],
];

// ネイティブアプリの通信ライブラリ（利用者の端末から来るので人間として扱い、記録しない）
const APP_CLIENTS = /^dalvik\/|\bcfnetwork\/[\d.]+ darwin\//i;

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const tokenRe = (t) => new RegExp(`(?:^|[^a-z0-9-])${escRe(t)}(?:$|[^a-z0-9-])`, "i");
const BOT_MATCHERS = BOTS.map((b) => ({ bot: b, res: (b.tokens ?? [b.name]).map(tokenRe) }));
const cleanName = (s) => s.replace(/[^\w.-]/g, "").slice(0, 40) || "other";

// 判定に使う UA の長さ（極端に長い UA で正規表現に時間をかけさせない）
const UA_MAX = 512;

/**
 * User-Agent からボットを判定する。人間（ブラウザ）なら null。
 * 返り値: { name, operator, category, ranges }（表に無いボットは operator: null, ranges: null）
 */
export function detectBot(ua) {
  const s = String(ua ?? "").trim().slice(0, UA_MAX);
  if (!s) return { name: "(UA なし)", operator: null, category: "other-bot", ranges: null };
  for (const { bot, res } of BOT_MATCHERS) if (res.some((re) => re.test(s))) return { name: bot.name, operator: bot.operator, category: bot.category, ranges: bot.ranges };
  if (APP_CLIENTS.test(s)) return null;
  for (const [name, re] of TOOLS) if (re.test(s)) return { name, operator: null, category: "other-bot", ranges: null };
  // 表に無いボット: 「XxxBot/1.0」の形・「+https://…」の連絡先・ブラウザの形をしていない UA
  // （「CUBOT」のような端末名を誤って拾わないよう、bot の文字だけでは判定しない）
  const versioned = s.match(/([a-z][\w.-]*?(?:bot|crawler|spider|scraper|fetcher))\/\d/i);
  if (versioned) return { name: cleanName(versioned[1]), operator: null, category: "other-bot", ranges: null };
  // 「compatible; Bytespider; …」のように、バージョンも連絡先の URL も無いもの。
  // 「compatible;」の直後の名前だけを見る（端末名は来ない場所なので、CUBOT などは拾わない）
  const compatible = s.match(/\bcompatible;\s*([a-z][\w.-]*?(?:bot|crawler|spider|scraper|fetcher))(?=[\s;),/]|$)/i);
  if (compatible) return { name: cleanName(compatible[1]), operator: null, category: "other-bot", ranges: null };
  if (/\+https?:\/\//i.test(s) || !/^mozilla\//i.test(s)) {
    const named = s.match(/([a-z][\w.-]*?(?:bot|crawler|spider|scraper|fetcher))\b/i) ?? s.match(/^([a-z][\w.-]*)/i);
    return { name: cleanName(named ? named[1] : "other"), operator: null, category: "other-bot", ranges: null };
  }
  return null;
}

// ---- IP / CIDR（IPv4・IPv6 とも自前で実装） ----
function parseV4(s) {
  const parts = s.split(".");
  if (parts.length !== 4) return null;
  let n = 0n;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p) || Number(p) > 255) return null;
    n = (n << 8n) | BigInt(p);
  }
  return n;
}

function parseV6(s) {
  let str = s;
  let tail = [];
  // 末尾の IPv4 表記（::ffff:1.2.3.4 など）
  const m = str.match(/^(.*:)(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (m) {
    const v4 = parseV4(m[2]);
    if (v4 == null) return null;
    tail = [Number(v4 >> 16n), Number(v4 & 0xffffn)];
    str = m[1].endsWith("::") ? m[1] : m[1].slice(0, -1);
  }
  const dbl = str.split("::");
  if (dbl.length > 2) return null;
  const hex = (part) => (part === "" ? [] : part.split(":"));
  const head = hex(dbl[0]);
  const rest = dbl.length === 2 ? hex(dbl[1]) : [];
  for (const g of [...head, ...rest]) if (!/^[0-9a-f]{1,4}$/i.test(g)) return null;
  const known = head.length + rest.length + tail.length;
  if (dbl.length === 1 ? known !== 8 : known > 7) return null;
  const groups = [...head.map((g) => parseInt(g, 16)), ...Array(8 - known).fill(0), ...rest.map((g) => parseInt(g, 16)), ...tail];
  if (dbl.length === 1 && groups.length !== 8) return null;
  return groups.reduce((n, g) => (n << 16n) | BigInt(g), 0n);
}

/** IP アドレスを { v: 4|6, n: BigInt } にする。IPv4 射影アドレス（::ffff:a.b.c.d）は IPv4 として扱う。不正なら null */
export function parseIp(input) {
  const s = String(input ?? "").trim().replace(/^\[|\]$/g, "").replace(/%.*$/, "");
  if (!s) return null;
  if (!s.includes(":")) {
    const n = parseV4(s);
    return n == null ? null : { v: 4, n };
  }
  const n = parseV6(s);
  if (n == null) return null;
  if (n >> 32n === 0xffffn) return { v: 4, n: n & 0xffffffffn };
  return { v: 6, n };
}

/** "a.b.c.d/nn" / "xxxx::/nn" を { v, net, mask, bits } にする。不正なら例外 */
export function parseCidr(cidr) {
  const [addr, len, extra] = String(cidr).split("/");
  const ip = parseIp(addr);
  const max = ip?.v === 4 ? 32 : 128;
  if (!ip || extra != null || !/^\d{1,3}$/.test(len ?? "") || Number(len) > max || (ip.v === 6 && !addr.includes(":")))
    throw new Error(`CIDR の形式が不正です: ${cidr}`);
  // "::ffff:1.2.3.4/120" のような射影表記は扱わない（各社の一覧には出てこない）
  if (ip.v === 4 && addr.includes(":")) throw new Error(`CIDR の形式が不正です（IPv4 射影表記）: ${cidr}`);
  const bits = Number(len);
  const all = (1n << BigInt(max)) - 1n;
  const mask = bits === 0 ? 0n : (all >> BigInt(max - bits)) << BigInt(max - bits);
  return { v: ip.v, net: ip.n & mask, mask, bits };
}

/** 範囲が広すぎないか（IPv4 は /16、IPv6 は /32 より広いものは、取得元の誤り・改ざんとみなす。全世界が「確認済み」になるのを防ぐ） */
function checkWidth(cidr) {
  const { v, bits } = parseCidr(cidr);
  if (bits < (v === 4 ? 16 : 32)) throw new Error(`CIDR の範囲が広すぎます: ${cidr}`);
}

/** ip が cidr の範囲内か（どちらも文字列） */
export function ipInCidr(ip, cidr) {
  const a = parseIp(ip);
  const c = parseCidr(cidr);
  return !!a && a.v === c.v && (a.n & c.mask) === c.net;
}

// 範囲の一覧は毎回パースしないよう、配列ごとに覚えておく
const compiled = new WeakMap();
function compile(prefixes) {
  let list = compiled.get(prefixes);
  if (!list) {
    list = prefixes.map(parseCidr);
    compiled.set(prefixes, list);
  }
  return list;
}

/** ip が prefixes（CIDR 文字列の配列）のどれかに入るか */
export function ipInRanges(ip, prefixes) {
  const a = parseIp(ip);
  if (!a) return false;
  return compile(prefixes).some((c) => c.v === a.v && (a.n & c.mask) === c.net);
}

/**
 * 名乗りの検証。bot は detectBot の結果、ranges は crawl-ranges.json の中身。
 * verified / unverified（IP が範囲外・IP なし）/ unknown（範囲が公開されていない・スナップショットに無い）
 */
export function verifyBot(bot, ip, ranges) {
  if (!bot) return "none";
  const set = bot.ranges ? ranges?.sets?.[bot.ranges] : null;
  if (!set?.prefixes?.length) return "unknown";
  return ipInRanges(ip, set.prefixes) ? "verified" : "unverified";
}

/** crawl-ranges.json の形式を確かめる（ネットワーク不要）。{ errors, warnings } */
export function checkRanges(ranges, { now = new Date(), maxAgeDays = 60 } = {}) {
  const errors = [];
  const warnings = [];
  if (!ranges || typeof ranges !== "object" || !ranges.sets || typeof ranges.sets !== "object") return { errors: ["sets がありません"], warnings };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ranges.fetchedAt ?? "")) errors.push("fetchedAt は YYYY-MM-DD で書いてください");
  for (const [key, set] of Object.entries(ranges.sets)) {
    if (!set || typeof set !== "object") {
      errors.push(`sets.${key} がオブジェクトではありません`);
      continue;
    }
    if (!RANGE_SOURCES[key]) warnings.push(`sets.${key} は判定表で使われていません`);
    if (typeof set.url !== "string" || !set.url.startsWith("https://")) errors.push(`sets.${key}.url は https:// の URL にしてください`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(set.fetchedAt ?? "")) errors.push(`sets.${key}.fetchedAt は YYYY-MM-DD で書いてください`);
    if (!Array.isArray(set.prefixes) || set.prefixes.length === 0) {
      errors.push(`sets.${key}.prefixes が空です`);
      continue;
    }
    for (const p of set.prefixes) {
      try {
        checkWidth(p);
      } catch (e) {
        errors.push(`sets.${key}.prefixes に不正な CIDR があります（${e.message}）`);
      }
    }
    if (set.fetchedAt) {
      const age = Math.floor((now - new Date(`${set.fetchedAt}T00:00:00Z`)) / 86400000);
      if (age > maxAgeDays) warnings.push(`sets.${key} は ${age} 日前に取得したものです（node crawl-ranges.mjs で更新）`);
    }
  }
  for (const key of Object.keys(RANGE_SOURCES)) if (!ranges.sets[key]) warnings.push(`sets.${key} がありません（そのボットは unknown になります）`);
  return { errors, warnings };
}

/** 各社の JSON（{ prefixes: [{ ipv4Prefix } | { ipv6Prefix }] }）から CIDR の配列を取り出す */
export function extractPrefixes(json) {
  if (!json || !Array.isArray(json.prefixes)) throw new Error("prefixes の配列がありません");
  const out = [];
  for (const p of json.prefixes) {
    const cidr = p?.ipv4Prefix ?? p?.ipv6Prefix;
    if (typeof cidr !== "string") continue;
    checkWidth(cidr); // 不正・広すぎるなら例外
    if (!out.includes(cidr)) out.push(cidr);
  }
  if (out.length === 0) throw new Error("CIDR が1件もありません");
  return out;
}

// ---- 設定 ----
export const DEFAULTS = {
  retentionDays: 90,
  storage: { binding: "CRAWL_DB" },
  // sites: "self" … 自分の siteId だけを表示（既定）/ "all" … 同じ D1 を共有するほかのアプリも切り替えて見られる
  dashboard: { path: "/__crawl", utcOffsetMinutes: 540, sites: "self" },
  // 記録の上限。false で無効
  //   perMinute / perDay … 同じ IP（IPv6 は /64 ごと）・同じカテゴリ。超えた分は行を作らず、件数だけ数える
  //   sitePerDay         … サイト全体で 1 日に記録する件数（IP を変えながらの大量アクセスでも D1 が埋まらないように）
  //   sitePerMinute      … 1 つの Worker インスタンスが 1 分に保存先へ書き込む回数（D1 の書き込み件数を抑える）
  rateLimit: { perMinute: 30, perDay: 1000, sitePerDay: 10000, sitePerMinute: 300 },
  ignorePaths: ["/favicon.ico", "/favicon.svg", "/apple-touch-icon.png", "/apple-touch-icon-precomposed.png"],
  // 記録しないボット（判定したボット名と大文字小文字を区別せず完全一致）。自分の死活監視など。
  // suspiciousPaths へのアクセスは、このボットでも記録する（UA は偽装できるため）
  ignoreBots: [],
  suspiciousPaths: [],
  disallowPaths: [],
  watchFiles: ["/robots.txt", "/llms.txt", "/llms-full.txt", "/sitemap.xml"],
  cron: null,
};

/** 既定値を埋めた設定 */
export function resolveConfig(c) {
  return {
    ...DEFAULTS,
    ...c,
    storage: { ...DEFAULTS.storage, ...c.storage },
    dashboard: { ...DEFAULTS.dashboard, ...c.dashboard },
    rateLimit: c.rateLimit === false ? false : { ...DEFAULTS.rateLimit, ...c.rateLimit },
  };
}

export function checkConfig(c) {
  const errors = [];
  const warnings = [];
  if (!c || typeof c !== "object") return { errors: ["設定がオブジェクトではありません"], warnings };
  if (typeof c.siteId !== "string" || !/^[a-z0-9][a-z0-9._-]{0,63}$/i.test(c.siteId))
    errors.push("siteId は英数字・. _ - の 64 文字以内で書いてください（1 つの D1 を複数アプリで共有するときの区別に使う）");
  if (c.retentionDays != null && !(Number.isInteger(c.retentionDays) && c.retentionDays >= 1 && c.retentionDays <= 3650))
    errors.push("retentionDays は 1〜3650 の整数にしてください");
  if (c.storage?.binding != null && !/^[A-Za-z_][A-Za-z0-9_]*$/.test(c.storage.binding)) errors.push("storage.binding は D1 の binding 名にしてください");
  const d = c.dashboard ?? {};
  if (d.path != null && (typeof d.path !== "string" || !/^\/[^?#]*$/.test(d.path) || d.path === "/"))
    errors.push('dashboard.path は "/" で始まるパスにしてください（"/" だけは不可）');
  if (d.utcOffsetMinutes != null && !(Number.isInteger(d.utcOffsetMinutes) && Math.abs(d.utcOffsetMinutes) <= 14 * 60))
    errors.push("dashboard.utcOffsetMinutes は -840〜840 の整数にしてください（日本は 540）");
  if (d.sites != null && !["self", "all"].includes(d.sites)) errors.push('dashboard.sites は "self"（自分の siteId だけ）か "all" にしてください');
  if (c.rateLimit != null && c.rateLimit !== false) {
    if (typeof c.rateLimit !== "object") errors.push("rateLimit は { perMinute, perDay, sitePerDay, sitePerMinute } か false にしてください");
    else
      for (const [key, max] of [["perMinute", 100000], ["perDay", 10000000], ["sitePerDay", 10000000], ["sitePerMinute", 100000]]) {
        const v = c.rateLimit[key];
        if (v != null && !(Number.isInteger(v) && v >= 1 && v <= max)) errors.push(`rateLimit.${key} は 1〜${max} の整数にしてください`);
      }
  }
  for (const key of ["ignorePaths", "suspiciousPaths", "disallowPaths", "watchFiles"]) {
    if (c[key] == null) continue;
    if (!Array.isArray(c[key])) errors.push(`${key} は配列にしてください`);
    else
      c[key].forEach((p, i) => {
        if (typeof p !== "string" || !p.startsWith("/")) errors.push(`${key}[${i}] は "/" で始めてください`);
      });
  }
  if (c.ignoreBots != null) {
    if (!Array.isArray(c.ignoreBots)) errors.push("ignoreBots は配列にしてください");
    else
      c.ignoreBots.forEach((b, i) => {
        // ボット名は英数字と . _ - だけに絞って判定する（detectBot の cleanName）ので、それ以外の文字は一致しない
        if (typeof b !== "string" || !/^[\w.-]{1,40}$/.test(b))
          errors.push(`ignoreBots[${i}] はダッシュボードに出るボット名（英数字・. _ - の 40 文字以内）にしてください`);
      });
  }
  if (c.cron != null && typeof c.cron !== "string") errors.push("cron は文字列にしてください（wrangler の triggers.crons と同じ値）");
  if (errors.length) return { errors, warnings };
  if (/^(example|my-app)$/.test(c.siteId)) warnings.push("siteId がサンプルのままです");
  if (!c.suspiciousPaths?.length) warnings.push("suspiciousPaths が空です（/.env などへのスキャンが記録されません）");
  return { errors, warnings };
}

// ---- パスの判定 ----
const lower = (s) => String(s).toLowerCase();

/** ignorePaths: 完全一致（"/" で終わる項目は前方一致） */
export function isIgnored(c, path) {
  return (c.ignorePaths ?? []).some((p) => (p.endsWith("/") ? path.startsWith(p) : path === p));
}

/** ignoreBots: 判定したボット名と完全一致（大文字小文字は区別しない） */
export function isIgnoredBot(c, botName) {
  if (!botName) return false;
  const name = lower(botName);
  return (c.ignoreBots ?? []).some((b) => lower(b) === name);
}

/** ダッシュボードのパス（末尾の "/" は同じ扱い） */
export function isDashboard(c, path) {
  const base = (c.dashboard?.path ?? DEFAULTS.dashboard.path).replace(/\/+$/, "");
  return path === base || path === base + "/";
}

/**
 * suspiciousPaths: パスのどこかに項目が現れ、その直後が終わり・"/"・"."・"-"・"_" なら一致（大文字小文字は区別しない）。
 * "/.env" は /.env /.env.local /api/.env に一致し、/.envoy には一致しない
 */
export function isSuspicious(c, path) {
  const p = lower(path);
  return (c.suspiciousPaths ?? []).some((pat) => {
    const t = lower(pat).replace(/\/+$/, "");
    if (!t) return false;
    for (let i = p.indexOf(t); i !== -1; i = p.indexOf(t, i + 1)) {
      const next = p[i + t.length];
      if (next === undefined || "/._-".includes(next)) return true;
    }
    return false;
  });
}

/** disallowPaths: robots.txt の Disallow と同じく前方一致 */
export function isDisallowed(c, path) {
  return (c.disallowPaths ?? []).some((p) => p && path.startsWith(p));
}

/**
 * 1 件のリクエストを記録用の行にする。記録しないもの（人間・ダッシュボード・ignorePaths・ignoreBots）は null。
 * ignoreBots のボット・ignorePaths のパスでも、suspiciousPaths へのアクセスは記録する（名乗りの偽装や除外パスの下でのスキャンで記録から消えないように）。
 * authFailed（ダッシュボードの認証に失敗した）は、ダッシュボードのパスでも suspicious として記録する（総当たりに気づけるように）。
 * info: { method, path, ua, ip, country, status, authFailed }, ranges: crawl-ranges.json の中身, now: Date
 */
export function buildRecord(c, info, ranges, now = new Date()) {
  // クエリ文字列とフラグメントは保存しない（トークンやメールアドレスが入っていることがある）
  const path = String(info.path ?? "/").split(/[?#]/)[0].slice(0, 512) || "/";
  const authFailed = !!info.authFailed;
  if (!authFailed && isDashboard(c, path)) return null;
  const suspicious = authFailed || isSuspicious(c, path);
  if (!suspicious && isIgnored(c, path)) return null;
  const bot = detectBot(info.ua);
  if (!bot && !suspicious) return null;
  if (!suspicious && isIgnoredBot(c, bot.name)) return null;
  return {
    ts: now.toISOString(),
    site: c.siteId,
    path,
    method: String(info.method ?? "GET").toUpperCase().slice(0, 10),
    status: Number(info.status) || 0,
    bot: bot?.name ?? null,
    category: bot?.category ?? "human",
    verify: verifyBot(bot, info.ip, ranges),
    disallowed: bot && isDisallowed(c, path) ? 1 : 0,
    suspicious: suspicious ? 1 : 0,
    // 人間のアクセスはここに来ない（上で null を返す）。IP はボットと suspicious のときだけ残る
    // IP と国は、形式が正しいものだけ残す（ヘッダーは偽装できる環境もあるため）
    ip: info.ip && parseIp(info.ip) ? String(info.ip).trim().slice(0, 64) : null,
    country: /^[A-Z0-9]{2}$/i.test(String(info.country ?? "")) ? String(info.country).toUpperCase() : null,
  };
}

// ---- 集計（D1 / SQLite の SQL を組み立てる。実行はアダプターが行う） ----
export const TABLE = "crawl_log";
export const INSERT_SQL = `INSERT INTO ${TABLE} (ts, site, path, method, status, bot, category, verify, disallowed, suspicious, ip, country) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
export const recordParams = (r) => [r.ts, r.site, r.path, r.method, r.status, r.bot, r.category, r.verify, r.disallowed, r.suspicious, r.ip, r.country];

/** 保持期間を過ぎた行を消す SQL（自分の siteId の行だけ。一度に消す件数を絞り、繰り返し呼ぶ） */
export function purgeQuery(site, before, limit = 5000) {
  return {
    sql: `DELETE FROM ${TABLE} WHERE id IN (SELECT id FROM ${TABLE} WHERE site = ? AND ts < ? LIMIT ?)`,
    params: [site, before, limit],
  };
}

export const RATE_TABLE = "crawl_rate";
export const DROPPED_TABLE = "crawl_dropped";
const DAY = 86400000;

/** その地域の日付（YYYY-MM-DD） */
export function localDay(date, offsetMin) {
  return new Date(new Date(date).getTime() + offsetMin * 60000).toISOString().slice(0, 10);
}

/**
 * 上限を数えるときの IP のキー。IPv6 は /64 にまとめる（1 台の機械が /64 の中でいくらでもアドレスを変えられるため）。
 * IPv4（IPv4 射影アドレスを含む）はそのまま。IP が無い・不正なら ""
 */
export function rateKeyIp(ip) {
  const a = parseIp(ip);
  if (!a) return "";
  if (a.v === 4) return [24, 16, 8, 0].map((s) => Number((a.n >> BigInt(s)) & 255n)).join(".");
  return [112, 96, 80, 64].map((s) => ((a.n >> BigInt(s)) & 0xffffn).toString(16)).join(":") + "::/64";
}

// サイト全体の 1 日の件数は、crawl_rate の ip = '*'・category = '*' の行で数える（実際の IP・カテゴリとは重ならない）
const SITE_KEY = "*";

/**
 * 1 件を記録する SQL（D1 の batch で 1 回のトランザクションとして実行する）。
 * rateLimit があるときは
 *   1 分の上限 … 同じ siteId・IP（IPv6 は /64）・カテゴリで、その分に来た回数（perMinute を超えた分は記録しない）
 *   1 日の上限 … 同じ siteId・IP・カテゴリで、その日に記録した件数（perDay に達したら、その日はもう記録しない）
 *   サイト全体 … 同じ siteId で、その日に記録した件数（sitePerDay に達したら、その日はもう記録しない）
 * で判定し、上限以内のときだけ crawl_log に入れる。上限を超えた分は crawl_dropped にその日の件数だけ数える（行は作らない）。
 *
 * 2 文目（crawl_log への INSERT）が行を入れたかを、3・4 文目は changes()（直前の文で変わった行数）で受け取る。
 * 1 日の数え上げを 2 文目の判定より後に増やしても、判定がずれないようにするため。
 * batch の文は 1 つの接続で順に実行されるので、changes() は必ず直前の文の結果になる。
 * 最後の SELECT はサイト全体のその日の件数を返す（アダプターが sitePerDay に達したかを知るため）
 */
export function writeStatements(c, row, now = new Date()) {
  const cfg = resolveConfig(c);
  if (!cfg.rateLimit) return [{ sql: INSERT_SQL, params: recordParams(row) }];
  const { perMinute, perDay, sitePerDay } = cfg.rateLimit;
  const ip = rateKeyIp(row.ip);
  const minute = `m:${new Date(now).toISOString().slice(0, 16)}`;
  const day = localDay(now, cfg.dashboard.utcOffsetMinutes);
  const dayKey = `d:${day}`;
  const key = [row.site, ip, row.category];
  const siteKey = [row.site, SITE_KEY, SITE_KEY];
  const conflict = `ON CONFLICT (site, ip, category, bucket) DO UPDATE SET n = n + 1`;
  const count = `COALESCE((SELECT n FROM ${RATE_TABLE} WHERE site = ? AND ip = ? AND category = ? AND bucket = ?), 0)`;
  const within = `${count} <= ? AND ${count} < ? AND ${count} < ?`;
  const withinParams = [...key, minute, perMinute, ...key, dayKey, perDay, ...siteKey, dayKey, sitePerDay];
  const cols = "ts, site, path, method, status, bot, category, verify, disallowed, suspicious, ip, country";
  return [
    { sql: `INSERT INTO ${RATE_TABLE} (site, ip, category, bucket, n) VALUES (?, ?, ?, ?, 1) ${conflict}`, params: [...key, minute] },
    { sql: `INSERT INTO ${TABLE} (${cols}) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE ${within}`, params: [...recordParams(row), ...withinParams] },
    // 記録したとき（changes() = 1）だけ、IP ごととサイト全体の 1 日の件数を増やす（この文の changes() は 2 か 0 になる）
    {
      sql: `INSERT INTO ${RATE_TABLE} (site, ip, category, bucket, n) SELECT ?, ?, ?, ?, 1 WHERE changes() = 1 UNION ALL SELECT ?, ?, ?, ?, 1 WHERE changes() = 1 ${conflict}`,
      params: [...key, dayKey, ...siteKey, dayKey],
    },
    // 記録しなかったとき（直前の文が何も変えていない）だけ、超過の件数を数える
    {
      sql: `INSERT INTO ${DROPPED_TABLE} (site, day, ip, category, n) SELECT ?, ?, ?, ?, 1 WHERE changes() = 0 ON CONFLICT (site, day, ip, category) DO UPDATE SET n = n + 1`,
      params: [row.site, day, ip, row.category],
    },
    { sql: `SELECT ${count} AS n`, params: [...siteKey, dayKey], siteDay: true },
  ];
}

/** 上限の数え上げと、超過の件数の古い行を消す SQL（自分の siteId だけ） */
export function purgeAuxQueries(c, site, now = new Date()) {
  const cfg = resolveConfig(c);
  const twoDaysAgo = new Date(new Date(now).getTime() - 2 * DAY);
  const keepFrom = localDay(new Date(now).getTime() - cfg.retentionDays * DAY, cfg.dashboard.utcOffsetMinutes);
  return [
    // 1 分・1 日の数え上げは、2 日より前のものは使わない
    {
      sql: `DELETE FROM ${RATE_TABLE} WHERE site = ? AND ((bucket LIKE 'm:%' AND bucket < ?) OR (bucket LIKE 'd:%' AND bucket < ?))`,
      params: [site, `m:${twoDaysAgo.toISOString().slice(0, 16)}`, `d:${localDay(twoDaysAgo, cfg.dashboard.utcOffsetMinutes)}`],
    },
    { sql: `DELETE FROM ${DROPPED_TABLE} WHERE site = ? AND day < ?`, params: [site, keepFrom] },
  ];
}

/**
 * Worker のインスタンスの中だけで数える上限（保存先に書く前の関門）。
 * check(row, now) の返り値:
 *   "ok"         … 保存先に書く
 *   "first-drop" … IP ごとの上限を超えた最初の 1 回（保存先に書いて、超過として数えさせる）
 *   "drop"       … 書かない（同じ IP の続きの超過・サイト全体の 1 日の上限に達したあと）
 *   "site-drop"  … このインスタンスの 1 分の書き込み（sitePerMinute）を超えた最初の 1 回（書かない）
 * markFull(now) … 保存先が「サイト全体の 1 日の上限に達した」と返したとき、その日はもう書かない
 * 同じ IP の続きの超過を保存先に書かないので、D1 の超過の件数（crawl_dropped）は実際より少なくなる（下限の目安）
 */
export function createMemoryLimiter(c) {
  const cfg = resolveConfig(c);
  const offset = cfg.dashboard.utcOffsetMinutes;
  const counts = new Map();
  // サイト全体の数え上げは counts と別に持つ（counts を消しても戻らないように）
  let site = { minute: "", n: 0 };
  let fullDay = null;
  return {
    check(row, now = new Date()) {
      if (!cfg.rateLimit) return "ok";
      const { perMinute, perDay, sitePerMinute } = cfg.rateLimit;
      const today = localDay(now, offset);
      if (fullDay === today) return "drop";
      const minuteKey = new Date(now).toISOString().slice(0, 16);
      const base = `${row.site}|${rateKeyIp(row.ip)}|${row.category}`;
      const minute = `${base}|m:${minuteKey}`;
      const day = `${base}|d:${today}`;
      if (counts.size > 10000) counts.clear(); // メモリを使いすぎない
      // 1 分は来た回数、1 日は記録した件数（writeStatements と同じ数え方）
      const m = (counts.get(minute) ?? 0) + 1;
      const d = counts.get(day) ?? 0;
      counts.set(minute, m);
      let verdict;
      if (m <= perMinute && d < perDay) verdict = "ok";
      else {
        const dropKey = `${base}|drop:${m > perMinute ? minute : day}`;
        if (counts.has(dropKey)) return "drop";
        counts.set(dropKey, 1);
        verdict = "first-drop";
      }
      // 保存先に書く分だけ、サイト全体の 1 分の回数に数える
      if (site.minute !== minuteKey) site = { minute: minuteKey, n: 0 };
      site.n++;
      if (site.n > sitePerMinute) return site.n === sitePerMinute + 1 ? "site-drop" : "drop";
      if (verdict === "ok") counts.set(day, d + 1);
      return verdict;
    },
    markFull(now = new Date()) {
      fullDay = localDay(now, offset);
    },
  };
}

/** 「その地域の今日の 0 時」を UTC の Date で */
function localMidnight(now, offsetMin) {
  const local = new Date(now.getTime() + offsetMin * 60000);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - offsetMin * 60000);
}

/**
 * URL のクエリから絞り込み条件を作る。
 *   days     … 1 / 7 / 30 / 90（既定 7。retentionDays を超えない）
 *   site     … 既定は自分の siteId。"*" で全サイト
 *   category … CATEGORIES のどれか。空なら全部
 */
export function parseFilters(c, params, now = new Date()) {
  const cfg = resolveConfig(c);
  const get = (k) => (params?.get ? params.get(k) : params?.[k]) ?? "";
  let days = parseInt(get("days"), 10);
  if (!Number.isFinite(days) || days < 1) days = 7;
  days = Math.min(days, cfg.retentionDays, 3650);
  // dashboard.sites が "all" のときだけ、ほかの siteId と "*"（全サイト）を受け付ける。既定（"self"）は常に自分の siteId
  const siteRaw = get("site");
  const site = cfg.dashboard.sites !== "all" ? cfg.siteId : siteRaw === "*" ? "*" : /^[a-z0-9][a-z0-9._-]{0,63}$/i.test(siteRaw) ? siteRaw : cfg.siteId;
  const cat = get("category");
  const category = CATEGORIES.includes(cat) ? cat : "";
  const offset = cfg.dashboard.utcOffsetMinutes;
  // 今日を含めて days 日分（その地域の 0 時で区切る）
  const since = new Date(localMidnight(now, offset).getTime() - (days - 1) * DAY);
  return { days, site, category, since: since.toISOString(), until: null, utcOffsetMinutes: offset };
}

/** 前日 1 日分（Discord のまとめ用） */
export function yesterdayFilters(c, now = new Date()) {
  const cfg = resolveConfig(c);
  const offset = cfg.dashboard.utcOffsetMinutes;
  const today = localMidnight(now, offset);
  return {
    days: 1,
    site: cfg.siteId,
    category: "",
    since: new Date(today.getTime() - DAY).toISOString(),
    until: today.toISOString(),
    utcOffsetMinutes: offset,
    label: new Date(today.getTime() - DAY + offset * 60000).toISOString().slice(0, 10),
  };
}

/** 集計の SQL 一式（名前 → { sql, params }）。値はすべてバインドする */
export function summaryQueries(c, f) {
  const cfg = resolveConfig(c);
  const where = ["ts >= ?"];
  const params = [f.since];
  if (f.until) where.push("ts < ?"), params.push(f.until);
  if (f.site && f.site !== "*") where.push("site = ?"), params.push(f.site);
  if (f.category) where.push("category = ?"), params.push(f.category);
  const W = (...extra) => ({ clause: "WHERE " + [...where, ...extra].join(" AND "), params: [...params] });
  const q = (sqlOf, extra = [], more = []) => {
    const w = W(...extra);
    return { sql: sqlOf(w.clause), params: [...w.params, ...more] };
  };
  const mod = `${f.utcOffsetMinutes >= 0 ? "+" : ""}${f.utcOffsetMinutes} minutes`;
  const files = cfg.watchFiles.length ? cfg.watchFiles : ["/robots.txt"];
  const list = (n) => `SELECT ts, site, path, method, status, bot, category, verify, ip, country FROM ${TABLE} ${n} ORDER BY ts DESC LIMIT 50`;
  return {
    categories: q((w) => `SELECT category, COUNT(*) AS n FROM ${TABLE} ${w} GROUP BY category ORDER BY n DESC`),
    daily: {
      sql: `SELECT strftime('%Y-%m-%d', ts, ?) AS day, COUNT(*) AS n FROM ${TABLE} ${W().clause} GROUP BY day ORDER BY day`,
      params: [mod, ...params],
    },
    bots: q((w) => `SELECT bot, category, verify, COUNT(*) AS n FROM ${TABLE} ${w} GROUP BY bot, category, verify ORDER BY n DESC LIMIT 500`, ["bot IS NOT NULL"]),
    paths: q((w) => `SELECT path, COUNT(*) AS n, COUNT(DISTINCT bot) AS bots FROM ${TABLE} ${w} GROUP BY path ORDER BY n DESC LIMIT 20`, ["bot IS NOT NULL", "suspicious = 0"]),
    userPaths: q((w) => `SELECT path, bot, COUNT(*) AS n, MAX(ts) AS last FROM ${TABLE} ${w} GROUP BY path, bot ORDER BY n DESC LIMIT 20`, ["category = 'user'"]),
    files: q(
      (w) => `SELECT path, bot, COUNT(*) AS n, MAX(ts) AS last FROM ${TABLE} ${w} GROUP BY path, bot ORDER BY path, n DESC LIMIT 100`,
      ["bot IS NOT NULL", `path IN (${files.map(() => "?").join(", ")})`],
      files,
    ),
    unverified: q(list, ["verify = 'unverified'"]),
    disallowed: q(list, ["disallowed = 1"]),
    suspicious: q(list, ["suspicious = 1"]),
    ...droppedQueries(f),
    // サイト全体の 1 日の上限（sitePerDay）に達した日（数え上げは 2 日分しか残らないので、今日と昨日だけ分かる）
    ...(cfg.rateLimit && f.site !== "*"
      ? {
          siteFull: {
            sql: `SELECT substr(bucket, 3) AS day FROM ${RATE_TABLE} WHERE site = ? AND ip = '${SITE_KEY}' AND category = '${SITE_KEY}' AND bucket LIKE 'd:%' AND n >= ? ORDER BY bucket`,
            params: [f.site, cfg.rateLimit.sitePerDay],
          },
        }
      : {}),
    // ほかのアプリの siteId は、dashboard.sites が "all" のときだけ一覧にする
    ...(cfg.dashboard.sites === "all" ? { sites: { sql: `SELECT DISTINCT site FROM ${TABLE} WHERE ts >= ? ORDER BY site LIMIT 100`, params: [f.since] } } : {}),
  };
}

/** 上限を超えて記録しなかった件数（日付はその地域の日付） */
function droppedQueries(f) {
  const where = ["day >= ?"];
  const params = [localDay(f.since, f.utcOffsetMinutes)];
  if (f.until) where.push("day < ?"), params.push(localDay(f.until, f.utcOffsetMinutes));
  if (f.site && f.site !== "*") where.push("site = ?"), params.push(f.site);
  if (f.category) where.push("category = ?"), params.push(f.category);
  const w = "WHERE " + where.join(" AND ");
  return {
    droppedTotal: { sql: `SELECT COALESCE(SUM(n), 0) AS n FROM ${DROPPED_TABLE} ${w}`, params },
    dropped: { sql: `SELECT ip, category, SUM(n) AS n FROM ${DROPPED_TABLE} ${w} GROUP BY ip, category ORDER BY n DESC LIMIT 50`, params: [...params] },
  };
}

/** summaryQueries の結果（名前 → 行の配列）を、ダッシュボード・JSON 用の形にまとめる */
export function shapeSummary(f, rows) {
  const r = (k) => rows[k] ?? [];
  const bots = new Map();
  for (const row of r("bots")) {
    const b = bots.get(row.bot) ?? { bot: row.bot, category: row.category, count: 0, verified: 0, unverified: 0, unknown: 0 };
    b.count += row.n;
    if (row.verify in b) b[row.verify] += row.n;
    bots.set(row.bot, b);
  }
  const categories = Object.fromEntries(r("categories").map((x) => [x.category, x.n]));
  return {
    range: { since: f.since, until: f.until, days: f.days, utcOffsetMinutes: f.utcOffsetMinutes },
    filter: { site: f.site, category: f.category },
    total: Object.values(categories).reduce((a, b) => a + b, 0),
    categories,
    daily: r("daily").map((x) => ({ day: x.day, count: x.n })),
    bots: [...bots.values()].sort((a, b) => b.count - a.count),
    paths: r("paths").map((x) => ({ path: x.path, count: x.n, bots: x.bots })),
    userPaths: r("userPaths").map((x) => ({ path: x.path, bot: x.bot, count: x.n, last: x.last })),
    files: r("files").map((x) => ({ path: x.path, bot: x.bot, count: x.n, last: x.last })),
    unverified: r("unverified"),
    disallowed: r("disallowed"),
    suspicious: r("suspicious"),
    dropped: {
      total: r("droppedTotal")[0]?.n ?? 0,
      rows: r("dropped").map((x) => ({ ip: x.ip || null, category: x.category, count: x.n })),
    },
    sites: r("sites").map((x) => x.site),
    siteFullDays: r("siteFull").map((x) => x.day),
  };
}

// ---- Basic 認証 ----
/** Authorization ヘッダーから Basic 認証のパスワードを取り出す（ユーザー名は見ない）。無ければ null */
export function basicPassword(header) {
  const m = /^Basic\s+([A-Za-z0-9+/=]+)\s*$/i.exec(header ?? "");
  if (!m) return null;
  let text;
  try {
    const bin = atob(m[1]);
    text = new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0)));
  } catch {
    return null;
  }
  const i = text.indexOf(":");
  return i === -1 ? null : text.slice(i + 1);
}

/** 文字列を時間一定で比べる（両方を SHA-256 にしてから全バイトを比べるので、長さや一致した位置で時間が変わらない） */
export async function safeEqual(a, b) {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([crypto.subtle.digest("SHA-256", enc.encode(String(a))), crypto.subtle.digest("SHA-256", enc.encode(String(b)))]);
  const u = new Uint8Array(x);
  const v = new Uint8Array(y);
  let diff = 0;
  for (let i = 0; i < u.length; i++) diff |= u[i] ^ v[i];
  return diff === 0;
}

// ---- ダッシュボード HTML ----
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);

/** ISO の日時を「12/04 19:03」（設定の時差）で */
export function localTime(iso, offsetMin) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const t = new Date(d.getTime() + offsetMin * 60000).toISOString();
  return `${t.slice(5, 7)}/${t.slice(8, 10)} ${t.slice(11, 16)}`;
}

const DAYS_CHOICES = [1, 7, 30, 90];

function table(head, rows, empty = "なし") {
  if (!rows.length) return `<p class="empty">${esc(empty)}</p>`;
  return `<div class="scroll"><table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows
    .map((cells) => `<tr>${cells.map((x) => `<td>${x}</td>`).join("")}</tr>`)
    .join("")}</tbody></table></div>`;
}

const catTag = (cat) => `<span class="tag c-${esc(cat)}">${esc(CATEGORY_LABELS[cat] ?? cat)}</span>`;
const verTag = (v) => `<span class="tag v-${esc(v)}">${esc(VERIFY_LABELS[v] ?? v)}</span>`;
const code = (s) => `<code>${esc(s)}</code>`;

/**
 * ダッシュボードの HTML。summary は shapeSummary の結果（保存先が無いときは null）。
 * 値はすべてエスケープする（パスや UA 由来の名前は外から送られてくる文字列）
 */
export function renderDashboard(c, summary, f, { notice = "" } = {}) {
  const cfg = resolveConfig(c);
  const off = f.utcOffsetMinutes;
  const t = (iso) => esc(localTime(iso, off));
  const qs = (extra) => {
    const p = new URLSearchParams({ days: String(f.days), site: f.site, ...(f.category ? { category: f.category } : {}), ...extra });
    return esc(`${cfg.dashboard.path}?${p}`);
  };
  const option = (value, label, selected) => `<option value="${esc(value)}"${selected ? " selected" : ""}>${esc(label)}</option>`;
  const sites = [...new Set([cfg.siteId, ...(summary?.sites ?? []), ...(f.site !== "*" ? [f.site] : [])])];
  const siteSelect =
    cfg.dashboard.sites === "all"
      ? `<label>サイト <select name="site">${option("*", "すべて", f.site === "*")}${sites.map((s) => option(s, s, s === f.site)).join("")}</select></label>`
      : "";
  const form = `<form method="get" action="${esc(cfg.dashboard.path)}" class="filters">
<label>期間 <select name="days">${DAYS_CHOICES.filter((d) => d <= cfg.retentionDays).map((d) => option(d, d === 1 ? "今日" : `${d} 日`, d === f.days)).join("")}</select></label>
${siteSelect}
<label>カテゴリ <select name="category">${option("", "すべて", !f.category)}${CATEGORIES.map((k) => option(k, CATEGORY_LABELS[k], k === f.category)).join("")}</select></label>
<button type="submit">絞り込む</button>
</form>`;

  let body;
  if (!summary) {
    body = `<p class="notice">${esc(notice || "保存先（D1）がないため、記録は console にだけ出ています。README の「D1 の準備」を参照してください。")}</p>`;
  } else {
    const s = summary;
    const max = Math.max(1, ...s.daily.map((d) => d.count));
    const cards = CATEGORIES.filter((k) => k !== "human" || s.categories.human)
      .map((k) => `<div class="card"><div class="num">${esc(s.categories[k] ?? 0)}</div><div class="lbl">${esc(CATEGORY_LABELS[k])}</div></div>`)
      .join("");
    const daily = s.daily.length
      ? `<div class="bars">${s.daily
          .map((d) => `<div class="bar"><span class="day">${esc(d.day.slice(5))}</span><span class="track"><span class="fill" style="width:${Math.round((d.count / max) * 100)}%"></span></span><span class="n">${esc(d.count)}</span></div>`)
          .join("")}</div>`
      : `<p class="empty">なし</p>`;
    const logRows = (rows) =>
      rows.map((r) => [t(r.ts), r.bot ? esc(r.bot) : '<span class="muted">（ブラウザ UA）</span>', code(r.path), esc(r.status), verTag(r.verify), esc(r.ip ?? ""), esc(r.country ?? "")]);
    const logHead = ["日時", "ボット", "パス", "応答", "検証", "IP", "国"];
    body = `
<section class="cards">${cards}<div class="card total"><div class="num">${esc(s.total)}</div><div class="lbl">合計</div></div></section>
<section><h2>日別件数</h2>${daily}</section>
<section><h2>ボット別</h2>${table(
      ["ボット", "カテゴリ", "件数", "確認済み", "範囲外", "範囲非公開"],
      s.bots.map((b) => [esc(b.bot), catTag(b.category), esc(b.count), esc(b.verified), b.unverified ? `<strong>${esc(b.unverified)}</strong>` : "0", esc(b.unknown)]),
    )}</section>
<section><h2>よく読まれたパス</h2>${table(["パス", "件数", "ボット数"], s.paths.map((p) => [code(p.path), esc(p.count), esc(p.bots)]))}</section>
<section><h2>利用者の依頼で AI が見に来たページ</h2><p class="hint">ChatGPT-User・Claude-User など。利用者が AI にアプリを調べさせた形跡です。</p>${table(
      ["パス", "ボット", "件数", "最後"],
      s.userPaths.map((p) => [code(p.path), esc(p.bot), esc(p.count), t(p.last)]),
    )}</section>
<section><h2>llms.txt・robots.txt・sitemap.xml を読んだボット</h2>${table(
      ["ファイル", "ボット", "件数", "最後"],
      s.files.map((p) => [code(p.path), esc(p.bot), esc(p.count), t(p.last)]),
    )}</section>
<section><h2>名乗りが IP と合わない（unverified）</h2><p class="hint">公開されている IP 範囲の外から来ています。UA の偽装の可能性があります（範囲が古いと正規のものも混じります）。</p>${table(logHead, logRows(s.unverified))}</section>
<section><h2>robots.txt で止めたパスに来たボット（disallowed）</h2><p class="hint">利用者の依頼で取得するボット（user）は robots.txt を守らない場合があると各社が明記しています。</p>${table(logHead, logRows(s.disallowed))}</section>
<section><h2>脆弱性スキャン（suspicious）</h2>${table(logHead, logRows(s.suspicious))}</section>
<section><h2>上限を超えて記録しなかった分（少なくとも ${esc(s.dropped?.total ?? 0)} 件）</h2><p class="hint">同じ IP（IPv6 は /64）・同じカテゴリの記録が上限（rateLimit）を超えた分は、行を作らず件数だけ数えています。D1 への書き込みを抑えるため、続けて超えた分の一部は数えていません。</p>${
      s.siteFullDays?.length
        ? `<p class="notice">サイト全体の 1 日の上限（rateLimit.sitePerDay）に達したため、${s.siteFullDays.map((d) => esc(d)).join("・")} はそれ以降を記録していません。大量のアクセスを受けている可能性があります。</p>`
        : ""
    }${table(
      ["IP", "カテゴリ", "件数"],
      (s.dropped?.rows ?? []).map((d) => [esc(d.ip ?? ""), catTag(d.category), esc(d.count)]),
    )}</section>`;
  }

  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>クローラーの記録 — ${esc(cfg.siteId)}</title>
<style>
:root{color-scheme:light dark;--bg:#fafafa;--fg:#1d1d1f;--muted:#6b6b70;--card:#fff;--line:#e3e3e6;--accent:#2f6fde;--warn:#b3261e}
@media (prefers-color-scheme:dark){:root{--bg:#141416;--fg:#ececef;--muted:#9a9aa2;--card:#1e1e22;--line:#2e2e34;--accent:#7aa7ff;--warn:#ff8a80}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.6 system-ui,-apple-system,"Hiragino Sans","Noto Sans JP",sans-serif}
main{max-width:960px;margin:0 auto;padding:16px}h1{font-size:1.25rem;margin:.2em 0}h2{font-size:1.02rem;margin:1.6em 0 .5em}
.sub{color:var(--muted);font-size:.85rem}.filters{display:flex;flex-wrap:wrap;gap:8px;align-items:end;margin:12px 0}
.filters label{display:flex;flex-direction:column;font-size:.8rem;color:var(--muted)}select,button{font:inherit;font-size:16px;padding:6px 8px;border:1px solid var(--line);border-radius:8px;background:var(--card);color:var(--fg)}
button{background:var(--accent);color:#fff;border:0}.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:8px}
.card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:10px}.num{font-size:1.4rem;font-weight:700}.lbl{font-size:.78rem;color:var(--muted)}
.scroll{overflow-x:auto;-webkit-overflow-scrolling:touch;border:1px solid var(--line);border-radius:10px;background:var(--card)}
table{border-collapse:collapse;width:100%;font-size:.86rem}th,td{padding:6px 8px;border-bottom:1px solid var(--line);text-align:left;white-space:nowrap}th{color:var(--muted);font-weight:600}
code{font-size:.82rem;word-break:break-all;white-space:normal}.tag{font-size:.75rem;padding:1px 6px;border-radius:6px;border:1px solid var(--line)}
.v-unverified{color:var(--warn);border-color:var(--warn)}.v-verified{color:var(--accent)}.hint,.empty,.muted{color:var(--muted);font-size:.82rem}
.notice{background:var(--card);border:1px solid var(--warn);border-radius:10px;padding:12px}
.bars{display:flex;flex-direction:column;gap:3px}.bar{display:grid;grid-template-columns:3.2em 1fr 3em;gap:6px;align-items:center;font-size:.82rem}
.track{background:var(--line);border-radius:4px;height:10px;overflow:hidden}.fill{display:block;height:100%;background:var(--accent)}.n{text-align:right}
footer{margin:2em 0 1em;font-size:.78rem;color:var(--muted)}
</style>
</head>
<body>
<main>
<h1>クローラーの記録</h1>
<div class="sub">${esc(f.site === "*" ? "すべてのサイト" : f.site)} ・ ${t(f.since)} から（${esc(f.days)} 日）</div>
${form}
${body}
<footer>UA は偽装できます。「確認済み」以外は参考値です。 ・ <a href="${qs({ format: "json" })}">JSON</a> ・ Crawl Kit ${esc(VERSION)}</footer>
</main>
</body>
</html>`;
}

// ---- Discord のまとめ ----
/** 前日のまとめの文（2000 字以内）。パスは外から送られてくる文字列なので入れない */
export function buildDigest(c, summary, label) {
  const cfg = resolveConfig(c);
  const s = summary;
  const lines = [`**${cfg.siteId}** のクローラー記録（${label}）: 合計 ${s.total} 件`];
  const cats = CATEGORIES.filter((k) => s.categories[k]).map((k) => `${CATEGORY_LABELS[k]} ${s.categories[k]}`);
  if (cats.length) lines.push(cats.join(" / "));
  const VERIFY_KEYS = ["verified", "unverified", "unknown"];
  const sum = (k) => s.bots.reduce((a, b) => a + (b[k] ?? 0), 0);
  // 範囲が公開されているボット（確認済みか範囲外がある）だけ、件数に内訳を付ける
  const breakdown = (b) =>
    (b.verified ?? 0) + (b.unverified ?? 0) > 0
      ? `（${VERIFY_KEYS.filter((k) => b[k]).map((k) => `${VERIFY_LABELS[k]} ${b[k]}`).join("・")}）`
      : "";
  const verify = VERIFY_KEYS.filter((k) => sum(k)).map((k) => `${VERIFY_LABELS[k]} ${sum(k)}`);
  if (verify.length) lines.push(`名乗りの検証: ${verify.join(" / ")}`);
  const top = s.bots.slice(0, 8).map((b) => `${b.bot} ${b.count}${breakdown(b)}`);
  if (top.length) lines.push(`ボット: ${top.join(", ")}`);
  const files = [...new Set(s.files.map((f) => f.path))].map((p) => `${p} ${s.files.filter((f) => f.path === p).reduce((a, f) => a + f.count, 0)}`);
  if (files.length) lines.push(`ファイル: ${files.join(", ")}`);
  // 範囲外は bots[] の合計（正確な件数）。disallowed / suspicious は一覧の件数（50 件で頭打ち）
  const capped = [s.disallowed.length && `disallowed ${s.disallowed.length}`, s.suspicious.length && `suspicious ${s.suspicious.length}`].filter(Boolean);
  const warn = [sum("unverified") && `${VERIFY_LABELS.unverified} ${sum("unverified")}`, ...capped].filter(Boolean);
  if (warn.length) lines.push(`⚠ ${warn.join(" / ")}${capped.length ? "（disallowed・suspicious は各 50 件まで）" : ""}`);
  if (s.dropped?.total) lines.push(`上限を超えて記録しなかった分: 少なくとも ${s.dropped.total} 件`);
  if (s.siteFullDays?.includes(label)) lines.push("⚠ サイト全体の 1 日の上限（sitePerDay）に達し、それ以降は記録していません");
  return lines.join("\n").replace(/[`@]/g, "").slice(0, 1900);
}
