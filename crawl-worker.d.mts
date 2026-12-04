// crawl-worker.mjs の型（TypeScript のプロジェクトから import するとき用）
import type { CrawlConfig, CrawlRecord, Filters, RangesSnapshot, Summary } from "./crawl-lib.mjs";

type Handler = (request: Request, env: any, ctx: any) => Response | Promise<Response>;
type ScheduledHandler = (controller: any, env: any, ctx: any) => unknown;

/** 保存先のアダプター（D1 以外を足すときはこの形で options.store に渡す） */
export interface CrawlStore {
  kind: string;
  write(row: CrawlRecord): Promise<void>;
  /** 集計できない保存先（console など）は null */
  summary: ((config: CrawlConfig, f: Filters) => Promise<Summary>) | null;
  purge(site: string, before: string): Promise<number>;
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
export function createConsoleStore(): CrawlStore;
export function resolveStore(config: CrawlConfig, env: any): CrawlStore;
export function crawlDashboard(config: CrawlConfig, request: Request, env: any, options?: CrawlOptions): Promise<Response>;
export function withCrawlLog(config: CrawlConfig, handler: Handler, options?: CrawlOptions): Handler;
export function runCrawlMaintenance(config: CrawlConfig, env: any, options?: CrawlOptions): Promise<{ purged: number; notified: boolean }>;
export function withCrawlScheduled(config: CrawlConfig, handler?: ScheduledHandler, options?: CrawlOptions): ScheduledHandler;
