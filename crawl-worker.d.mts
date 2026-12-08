// crawl-worker.mjs の型（TypeScript のプロジェクトから import するとき用）
import type { CrawlConfig, CrawlRecord, Filters, LimiterVerdict, RangesSnapshot, Summary } from "./crawl-lib.mjs";

type Handler = (request: Request, env: any, ctx: any) => Response | Promise<Response>;
type ScheduledHandler = (controller: any, env: any, ctx: any) => unknown;

/** 保存先のアダプター（D1 以外を足すときはこの形で options.store に渡す） */
export interface CrawlStore {
  kind: string;
  /** { siteFull: true } を返すと、そのインスタンスはその日もう書かない（サイト全体の 1 日の上限） */
  write(row: CrawlRecord, ctx?: { config?: CrawlConfig; now?: Date; verdict?: LimiterVerdict }): Promise<{ siteFull?: boolean } | void>;
  /** 集計できない保存先（console など）は null */
  summary: ((config: CrawlConfig, f: Filters) => Promise<Summary>) | null;
  purge(site: string, before: string, ctx?: { config?: CrawlConfig; now?: Date }): Promise<number>;
}
export interface CrawlOptions {
  /** crawl-ranges.json の中身（既定は同梱のもの） */
  ranges?: RangesSnapshot;
  store?: (env: any) => CrawlStore;
  now?: () => Date;
  fetch?: typeof fetch;
}

export const VERSION: string;
export const MIN_TOKEN_LENGTH: number;
export function createD1Store(db: any): CrawlStore;
type Limiter = { check(row: CrawlRecord, now?: Date): LimiterVerdict };
export function createConsoleStore(limiter?: Limiter | null): CrawlStore;
export function resolveStore(config: CrawlConfig, env: any, limiter?: Limiter | null): CrawlStore;
export function crawlDashboard(config: CrawlConfig, request: Request, env: any, options?: CrawlOptions): Promise<Response>;
export function withCrawlLog(config: CrawlConfig, handler: Handler, options?: CrawlOptions): Handler;
export function runCrawlMaintenance(config: CrawlConfig, env: any, options?: CrawlOptions): Promise<{ purged: number; notified: boolean }>;
export function withCrawlScheduled(config: CrawlConfig, handler?: ScheduledHandler, options?: CrawlOptions): ScheduledHandler;
