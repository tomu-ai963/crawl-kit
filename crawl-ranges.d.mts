// crawl-ranges.mjs の型（組み込み先のスクリプト・テストから import するとき用）
import type { RangeSet, RangesSnapshot } from "./crawl-lib.mjs";

export const VERSION: string;
export const DEFAULT_FILE: string;
export function fetchSet(key: string, opts?: { fetch?: typeof fetch; timeoutMs?: number }): Promise<RangeSet>;
export function fetchAll(previous?: RangesSnapshot | null, opts?: { fetch?: typeof fetch; timeoutMs?: number }): Promise<{ snapshot: RangesSnapshot; failed: string[] }>;
export function main(argv: string[], opts?: { fetch?: typeof fetch; timeoutMs?: number }): Promise<number>;
