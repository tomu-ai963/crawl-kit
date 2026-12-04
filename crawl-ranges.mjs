#!/usr/bin/env node
// 各社が公開しているクローラーの IP 範囲を取得して crawl-ranges.json に書き出す（依存なし・Node 18+）
// 使い方: node crawl-ranges.mjs [出力先] [--check] [--version]
//   node crawl-ranges.mjs                    crawl-ranges.json を最新にする（取得元は crawl-lib.mjs の RANGE_SOURCES）
//   node crawl-ranges.mjs crawl/crawl-ranges.json
//   node crawl-ranges.mjs --check            ネットワークを使わず、今のファイルの形式だけを確かめる（不正なら終了コード 1）
//   node crawl-ranges.mjs --version          kit の版を表示する
//
// 取得に失敗した会社の分は、前回のスナップショットを残して ⚠ を出す（終了コード 1）。
// 範囲が古くなると、正規のクローラーが unverified（範囲外）になる。月に1回ほど更新してコミットする。
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { VERSION as LIB_VERSION, RANGE_SOURCES, extractPrefixes, checkRanges } from "./crawl-lib.mjs";

// 版の番号（crawl-lib.mjs と同じでなければ、片方だけ差し替えたことになる）
export const VERSION = "0.2.0";
if (LIB_VERSION !== VERSION)
  throw new Error(`crawl-ranges.mjs (${VERSION}) と crawl-lib.mjs (${LIB_VERSION}) の版が違います。kit のファイルは丸ごと差し替えてください`);

export const DEFAULT_FILE = fileURLToPath(new URL("./crawl-ranges.json", import.meta.url));
const today = () => new Date().toISOString().slice(0, 10);

/** 1 社分を取得する。{ url, creationTime, fetchedAt, prefixes } */
export async function fetchSet(key, { fetch: doFetch = fetch, timeoutMs = 20000 } = {}) {
  const src = RANGE_SOURCES[key];
  if (!src) throw new Error(`取得元がありません: ${key}`);
  const res = await doFetch(src.url, { headers: { accept: "application/json", "user-agent": "crawl-kit-ranges" }, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`${src.url} が ${res.status} を返しました`);
  const json = JSON.parse(await res.text());
  return { url: src.url, doc: src.doc, creationTime: typeof json.creationTime === "string" ? json.creationTime : null, fetchedAt: today(), prefixes: extractPrefixes(json) };
}

/** すべての取得元を取りに行く。失敗した分は previous（前回のスナップショット）から残す */
export async function fetchAll(previous = null, options = {}) {
  const sets = {};
  const failed = [];
  for (const key of Object.keys(RANGE_SOURCES)) {
    try {
      sets[key] = await fetchSet(key, options);
    } catch (e) {
      failed.push(`${key}: ${e.message}`);
      if (previous?.sets?.[key]) sets[key] = previous.sets[key];
    }
  }
  return { snapshot: { generatedBy: "Crawl Kit crawl-ranges.mjs", fetchedAt: today(), sets }, failed };
}

export async function main(argv, options = {}) {
  const flags = new Set(argv.filter((a) => a.startsWith("--")));
  const [file = DEFAULT_FILE] = argv.filter((a) => !a.startsWith("--"));
  if (flags.has("--version")) {
    console.log(VERSION);
    return 0;
  }
  for (const f of flags) {
    if (!["--check"].includes(f)) {
      console.error(`✖ 不明なオプション: ${f}`);
      return 1;
    }
  }
  const previous = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;

  if (flags.has("--check")) {
    if (!previous) {
      console.error(`✖ ${file} がありません`);
      return 1;
    }
    const { errors, warnings } = checkRanges(previous);
    errors.forEach((e) => console.error(`✖ ${e}`));
    warnings.forEach((w) => console.warn(`⚠ ${w}`));
    if (!errors.length) {
      const n = Object.values(previous.sets).reduce((a, s) => a + s.prefixes.length, 0);
      console.log(`✔ ${file}: ${Object.keys(previous.sets).length} 件の取得元・${n} 件の範囲（取得日 ${previous.fetchedAt}）`);
    }
    return errors.length ? 1 : 0;
  }

  const { snapshot, failed } = await fetchAll(previous, options);
  const { errors } = checkRanges(snapshot);
  if (errors.length) {
    errors.forEach((e) => console.error(`✖ ${e}`));
    return 1;
  }
  writeFileSync(file, JSON.stringify(snapshot, null, 1) + "\n");
  for (const [key, s] of Object.entries(snapshot.sets)) console.log(`${s.fetchedAt === snapshot.fetchedAt ? "✔" : "⚠"} ${key}: ${s.prefixes.length} 件`);
  failed.forEach((f) => console.warn(`⚠ 取得に失敗したため前回の分を残しました: ${f}`));
  console.log(`→ ${file}`);
  return failed.length ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((code) => (process.exitCode = code));
}
