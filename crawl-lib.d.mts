// crawl-lib.mjs の型（TypeScript のプロジェクトから import するとき用）
export type Category = "training" | "search" | "user" | "search-engine" | "other-bot" | "human";
export type Verify = "verified" | "unverified" | "unknown" | "none";

export interface CrawlConfig {
  /** 1 つの D1 を複数アプリで共有するときの区別（英数字・. _ -、64 文字以内） */
  siteId: string;
  /** 保持日数（既定 90）。scheduled で過ぎた行を消す */
  retentionDays?: number;
  /** D1 の binding 名（既定 CRAWL_DB）。無ければ console に出すだけ */
  storage?: { binding?: string };
  /**
   * ダッシュボード（既定 /__crawl）・日別集計の時差（分。既定 540 = 日本）・表示するサイト
   * （"self" = 自分の siteId だけ（既定）/ "all" = 同じ D1 のほかのアプリも切り替えて見られる）
   */
  dashboard?: { path?: string; utcOffsetMinutes?: number; sites?: "self" | "all" };
  /**
   * 記録の上限。false で無効。
   * perMinute / perDay … 同じ IP（IPv6 は /64）・同じカテゴリ（既定 1 分 30 回・1 日 1000 件）。超えた分は件数だけ数える
   * sitePerDay … サイト全体で 1 日に記録する件数（既定 10000）
   * sitePerMinute … 1 つの Worker インスタンスが 1 分に保存先へ書き込む回数（既定 300）
   */
  rateLimit?: { perMinute?: number; perDay?: number; sitePerDay?: number; sitePerMinute?: number } | false;
  /** 記録しないパス（完全一致。"/" で終わる項目は前方一致） */
  ignorePaths?: string[];
  /** 記録しないボット（ダッシュボードに出るボット名と完全一致。大文字小文字は区別しない）。suspiciousPaths へのアクセスは記録する */
  ignoreBots?: string[];
  /** UA に関係なく記録するパス（/.env など。パスのどこかに現れれば一致） */
  suspiciousPaths?: string[];
  /** ボットが来たら disallowed の印を付けるパス（robots.txt の Disallow と同じ前方一致） */
  disallowPaths?: string[];
  /** 読まれたかを一覧にするファイル（既定 robots.txt / llms.txt / llms-full.txt / sitemap.xml） */
  watchFiles?: string[];
  /** wrangler の triggers.crons のうち、この kit の定期処理を動かすもの（省略時はすべての cron で動く） */
  cron?: string | null;
  [key: string]: unknown;
}

export interface BotEntry {
  name: string;
  tokens?: string[];
  operator: string;
  category: Category;
  ranges: string | null;
}
export interface DetectedBot {
  name: string;
  operator: string | null;
  category: Category;
  ranges: string | null;
}
export interface RangeSet {
  url: string;
  doc?: string;
  creationTime?: string | null;
  fetchedAt: string;
  prefixes: string[];
}
export interface RangesSnapshot {
  generatedBy?: string;
  fetchedAt: string;
  sets: Record<string, RangeSet>;
}
export interface CrawlRecord {
  ts: string;
  site: string;
  path: string;
  method: string;
  status: number;
  bot: string | null;
  category: Category;
  verify: Verify;
  disallowed: 0 | 1;
  suspicious: 0 | 1;
  ip: string | null;
  country: string | null;
}
export interface RequestInfo {
  method?: string;
  path?: string;
  ua?: string | null;
  ip?: string | null;
  country?: string | null;
  status?: number;
  /** ダッシュボードの認証に失敗した（ダッシュボードのパスでも suspicious として記録する） */
  authFailed?: boolean;
}
export interface Filters {
  days: number;
  /** "*" はすべてのサイト */
  site: string;
  category: Category | "";
  since: string;
  until: string | null;
  utcOffsetMinutes: number;
  label?: string;
}
export interface LogRow {
  ts: string;
  site: string;
  path: string;
  method: string;
  status: number;
  bot: string | null;
  category: Category;
  verify: Verify;
  ip: string | null;
  country: string | null;
}
export interface Summary {
  range: { since: string; until: string | null; days: number; utcOffsetMinutes: number };
  filter: { site: string; category: string };
  total: number;
  categories: Partial<Record<Category, number>>;
  daily: { day: string; count: number }[];
  bots: { bot: string; category: Category; count: number; verified: number; unverified: number; unknown: number }[];
  paths: { path: string; count: number; bots: number }[];
  userPaths: { path: string; bot: string; count: number; last: string }[];
  files: { path: string; bot: string; count: number; last: string }[];
  unverified: LogRow[];
  disallowed: LogRow[];
  suspicious: LogRow[];
  /** 上限を超えて記録しなかった件数 */
  dropped: { total: number; rows: { ip: string | null; category: Category; count: number }[] };
  /** dashboard.sites が "all" のときだけ、同じ D1 にあるほかの siteId */
  sites: string[];
  /** サイト全体の 1 日の上限（sitePerDay）に達した日（今日と昨日の分だけ） */
  siteFullDays: string[];
}
export interface Query {
  sql: string;
  params: unknown[];
  /** writeStatements の最後の SELECT（サイト全体のその日の件数を返す） */
  siteDay?: boolean;
}

export const VERSION: string;
export const CATEGORIES: Category[];
export const CATEGORY_LABELS: Record<Category, string>;
export const VERIFY_LABELS: Record<Verify, string>;
export const RANGE_SOURCES: Record<string, { url: string; doc: string }>;
export const BOTS: BotEntry[];
export const DEFAULTS: Required<Omit<CrawlConfig, "siteId">>;
export const TABLE: string;
export const RATE_TABLE: string;
export const DROPPED_TABLE: string;
export const INSERT_SQL: string;
export function detectBot(ua: string | null | undefined): DetectedBot | null;
export function parseIp(ip: string | null | undefined): { v: 4 | 6; n: bigint } | null;
export function parseCidr(cidr: string): { v: 4 | 6; net: bigint; mask: bigint; bits: number };
export function ipInCidr(ip: string, cidr: string): boolean;
export function ipInRanges(ip: string | null | undefined, prefixes: string[]): boolean;
export function verifyBot(bot: DetectedBot | null, ip: string | null | undefined, ranges: RangesSnapshot | null | undefined): Verify;
export function checkRanges(ranges: unknown, opts?: { now?: Date; maxAgeDays?: number }): { errors: string[]; warnings: string[] };
export function extractPrefixes(json: unknown): string[];
export function resolveConfig(c: CrawlConfig): CrawlConfig & typeof DEFAULTS;
export function checkConfig(c: CrawlConfig): { errors: string[]; warnings: string[] };
export function isIgnored(c: CrawlConfig, path: string): boolean;
export function isIgnoredBot(c: CrawlConfig, botName: string | null | undefined): boolean;
export function isDashboard(c: CrawlConfig, path: string): boolean;
export function isSuspicious(c: CrawlConfig, path: string): boolean;
export function isDisallowed(c: CrawlConfig, path: string): boolean;
export function buildRecord(c: CrawlConfig, info: RequestInfo, ranges: RangesSnapshot | null, now?: Date): CrawlRecord | null;
export function recordParams(r: CrawlRecord): unknown[];
export function purgeQuery(site: string, before: string, limit?: number): Query;
export function localDay(date: Date | string | number, offsetMin: number): string;
export function writeStatements(c: CrawlConfig, row: CrawlRecord, now?: Date): Query[];
export function purgeAuxQueries(c: CrawlConfig, site: string, now?: Date): Query[];
export function rateKeyIp(ip: string | null | undefined): string;
export type LimiterVerdict = "ok" | "drop" | "first-drop" | "site-drop";
export function createMemoryLimiter(c: CrawlConfig): { check(row: CrawlRecord, now?: Date): LimiterVerdict; markFull(now?: Date): void };
export function parseFilters(c: CrawlConfig, params: URLSearchParams | Record<string, string>, now?: Date): Filters;
export function yesterdayFilters(c: CrawlConfig, now?: Date): Filters & { label: string };
export function summaryQueries(c: CrawlConfig, f: Filters): Record<string, Query>;
export function shapeSummary(f: Filters, rows: Record<string, any[]>): Summary;
export function basicPassword(header: string | null | undefined): string | null;
export function safeEqual(a: string, b: string): Promise<boolean>;
export function localTime(iso: string, offsetMin: number): string;
export function renderDashboard(c: CrawlConfig, summary: Summary | null, f: Filters, opts?: { notice?: string }): string;
export function buildDigest(c: CrawlConfig, summary: Summary, label: string): string;
