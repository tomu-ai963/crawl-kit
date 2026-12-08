# Claude Code に渡す組み込みプロンプト

このリポジトリに `crawl/` フォルダ（Crawl Kit）を置いた状態で、以下をそのまま貼り付けてください。
`<プロダクト名>` と `<siteId>` の部分だけ書き換えます。

---

```
/goal このリポジトリに Crawl Kit（crawl/ フォルダ）を組み込み、AI クローラー・ボットの訪問をローカルで記録・確認できる状態にする。

## 前提
- crawl/README.md を最初に読み、構成と組み込み方を把握すること
- 対象プロダクト: <プロダクト名>
- siteId: <siteId>（1 つの D1 を複数アプリで共有するときの区別。英数字・. _ -）
- crawl/ の kit のファイルは編集しない。設定は crawl/crawl.config.json だけ

## 手順
1. リポジトリの構成を調べ、Cloudflare Workers で配信しているかを判定する
   - GitHub Pages だけの配信なら、記録できない（README「GitHub Pages だけの配信では記録できない」）。止めて報告する
2. crawl/crawl.config.json を埋める
   - siteId を上の値にする
   - geo/geo.config.json があれば、aiCrawlers.disallowPaths を disallowPaths にそのまま写す。無ければ robots.txt の Disallow から写す
   - アプリの実在するパスが suspiciousPaths に一致しないか確認する（例: アプリが /config.php を本当に配信しているなら外す）
   - favicon など記録しなくてよい静的ファイルを ignorePaths に入れる
   - 自分で動かしている死活監視などがあれば、そのボット名を ignoreBots に入れる（README「自分の監視を記録しない」。決めた内容を報告する）
   - 1 つの D1 をほかのアプリと共有する場合、dashboard.sites は既定の "self" のままにする（全アプリを見る 1 つだけ "all"。決めた内容を報告する）
   - rateLimit は既定（IP ごとに 1 分 30 回・1 日 1000 件、サイト全体で 1 日 10000 件、インスタンスごとに 1 分 300 回）のままでよい。変えるなら理由を報告する
3. 既存の fetch を withCrawlLog() で包む（既存ルーティングは壊さない）
   - withGeo を使っていれば withCrawlLog(crawlConfig, withGeo(geoConfig, handler)) の順にする
   - 既存の scheduled があれば withCrawlScheduled(crawlConfig, 既存の scheduled) で包む
   - ダッシュボードのパス（既定 /__crawl）が既存のルートとぶつからないか確認する
4. 静的アセットを使っている場合は、wrangler 設定の assets.run_worker_first に、
   ボットに読まれたいページと /llms.txt /robots.txt /sitemap.xml を入れる（README の注意を読み、true にするかは判断を報告する）
5. wrangler 設定に d1_databases（binding: CRAWL_DB）と triggers.crons（crawl.config.json の cron と同じ値）を足す
   - database_id は本番の D1 を作るまではローカル用のダミーにし、その旨を報告する
   - crawl/schema.sql を migrations/0001_crawl_kit.sql にコピーする（既存の migrations があれば番号を続ける）
6. .gitignore に .dev.vars* と .wrangler/ があるか確認し、無ければ足す
7. ローカル用の CRAWL_TOKEN を .dev.vars に生成して置く（値は画面・ログ・報告に出さない）

## 完了条件
- npx wrangler d1 migrations apply <D1 名> --local でテーブルができる
- wrangler dev で次を curl で確認する
  - GPTBot を名乗るリクエストが unverified として記録される
  - 普通のブラウザ UA は記録されない
  - /.env へのアクセスが suspicious として記録される
  - /__crawl が Basic 認証付きで表示され、?format=json で JSON が返る
  - 同じ UA で rateLimit.perMinute を超えて連続アクセスすると、超えた分が JSON の dropped に数えられる（続けて超えた分は数えないので、件数は 1 以上でよい）
  - /__crawl に誤ったパスワードを送ると、suspicious として記録される
  - 静的アセットを使っている場合、run_worker_first に入れたページ（/ や /llms.txt）を GPTBot で取得して記録される
- node crawl/crawl-ranges.mjs crawl/crawl-ranges.json --check が通る（既存のテストがあれば、そこに入れてもよい）
- 既存のテストがすべて通る
- 変更内容のサマリーと、本番で必要な作業（D1 の作成・本番のマイグレーション・CRAWL_TOKEN の登録・Discord の webhook）を
  コマンドつきで報告する

※ 本番デプロイ・本番の D1 の作成やマイグレーション（--remote）・wrangler secret put は行わないこと
```
