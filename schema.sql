-- Crawl Kit: D1 のテーブル定義
-- マイグレーションとして使う場合は migrations/0001_crawl_kit.sql などにコピーして `wrangler d1 migrations apply` する。
-- 何度実行しても同じ結果になる（IF NOT EXISTS）。
CREATE TABLE IF NOT EXISTS crawl_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts TEXT NOT NULL,                    -- 日時（UTC の ISO 8601）
  site TEXT NOT NULL,                  -- crawl.config.json の siteId（1 つの D1 を複数アプリで共有するため）
  path TEXT NOT NULL,                  -- パス（クエリは保存しない）
  method TEXT NOT NULL,
  status INTEGER NOT NULL,             -- 応答のステータス（ハンドラーが例外を投げたら 500）
  bot TEXT,                            -- ボット名（ブラウザ UA の suspicious は NULL）
  category TEXT NOT NULL,              -- training / search / user / search-engine / other-bot / human
  verify TEXT NOT NULL,                -- verified / unverified / unknown / none
  disallowed INTEGER NOT NULL DEFAULT 0, -- disallowPaths にボットが来た
  suspicious INTEGER NOT NULL DEFAULT 0, -- suspiciousPaths へのアクセス
  ip TEXT,                             -- ボットと suspicious のときだけ（人間のアクセスは行ごと保存しない）
  country TEXT                         -- request.cf.country
);
CREATE INDEX IF NOT EXISTS crawl_log_site_ts ON crawl_log (site, ts);
CREATE INDEX IF NOT EXISTS crawl_log_ts ON crawl_log (ts);

-- 0.2.0 から: 記録の上限（rateLimit）
-- 同じ siteId・IP・カテゴリの、1 分（bucket = 'm:YYYY-MM-DDTHH:MM'・UTC）と 1 日（'d:YYYY-MM-DD'・設定の時差）の件数
CREATE TABLE IF NOT EXISTS crawl_rate (
  site TEXT NOT NULL,
  ip TEXT NOT NULL,                    -- IP が無いときは ''
  category TEXT NOT NULL,
  bucket TEXT NOT NULL,
  n INTEGER NOT NULL,
  PRIMARY KEY (site, ip, category, bucket)
);
-- 上限を超えて記録しなかった分（行は作らず、日ごとの件数だけ）
CREATE TABLE IF NOT EXISTS crawl_dropped (
  site TEXT NOT NULL,
  day TEXT NOT NULL,                   -- 設定の時差での日付 YYYY-MM-DD
  ip TEXT NOT NULL,
  category TEXT NOT NULL,
  n INTEGER NOT NULL,
  PRIMARY KEY (site, day, ip, category)
);
