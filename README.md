# Crawl Kit

Cloudflare Workers に組み込むと、AI クローラー・ボットが**いつ・どのページを**見に来たかを記録し、ダッシュボードで確認できるキットです。
依存パッケージはありません（Node 18+。テストの D1 は `node:sqlite` を使うので Node 22.5+、無ければその分はスキップ）。

姉妹キットの [GEO Kit](https://github.com/tomu-ai963/geo-kit)（AI に読み取ってもらうための llms.txt・robots.txt など）と重ねて使えます。

```bash
git clone https://github.com/tomu-ai963/crawl-kit.git
```

必要なファイルを自分のリポジトリにコピーして使います（npm には公開していません）。
手順は「[組み込み方](#組み込み方cloudflare-workers)」にあります。Claude Code に任せる場合は、[CLAUDE_CODE_PROMPT.md](CLAUDE_CODE_PROMPT.md) を貼り付けてください。

## 見えるもの

| 知りたいこと | ダッシュボードの欄 |
|---|---|
| AI がどれだけ・どのページを見に来たか | 日別件数・ボット別・よく読まれたパス |
| 利用者が AI 経由でアプリを調べた形跡 | 利用者の依頼で AI が見に来たページ（ChatGPT-User・Claude-User など） |
| llms.txt / robots.txt / sitemap.xml が読まれたか | llms.txt・robots.txt・sitemap.xml を読んだボット |
| robots.txt が守られているか | robots.txt で止めたパスに来たボット（disallowed） |
| 名乗りの偽装 | 名乗りが IP と合わない（unverified） |
| 脆弱性スキャン | 脆弱性スキャン（suspicious。`/.env` `/wp-admin` など） |

**人間（ブラウザ）のアクセスは、IP も含めて一切保存しません。** 記録するのはボットと判定したリクエストと、suspicious のパスへのアクセスだけです。

## ファイル構成

```
crawl.config.json   ← アプリごとに編集するのはここだけ
crawl-lib.mjs       ← 判定・検証・集計・ダッシュボード HTML（Node / Workers 共通、副作用なし）
crawl-worker.mjs    ← Workers 用: withCrawlLog（記録・ダッシュボード）と withCrawlScheduled（cron）
crawl-ranges.json   ← 各社が公開している IP 範囲のスナップショット（取得日・取得元 URL 入り）
crawl-ranges.mjs    ← crawl-ranges.json を更新する CLI（--check で形式だけ確認）
schema.sql          ← D1 のテーブル定義（マイグレーションとして使える形）
*.d.mts             ← TypeScript から import するときの型
example/            ← ローカル確認用の最小の Worker（wrangler dev）
```

組み込み先では、コピーした kit のファイルに**手を入れない**でください（kit を更新したら丸ごと差し替える）。設定は `crawl.config.json` だけです。
足りない機能は kit 側に入れます。

#### 版の番号（コピー元とのずれに気づく）

`crawl-lib.mjs` / `crawl-worker.mjs` / `crawl-ranges.mjs` は `VERSION` を export します（今は `0.5.0`）。

- 版が違うと、import した時点でエラーになります（一部のファイルだけ差し替えた状態を防ぐ）
- `node crawl/crawl-ranges.mjs --version` で、組み込み先の版を表示できます
- 組み込み先のテストに版を書いておくと、kit を更新したときに更新し忘れたリポジトリが分かります

  ```js
  import { VERSION } from "../crawl/crawl-lib.mjs";
  assert.equal(VERSION, "0.5.0"); // kit 本体の package.json の version と同じにする
  ```

`test/` `example/` `package.json` は kit 自体のテスト用です。組み込み先にはコピー不要です。

## 判定のしくみ

### カテゴリ

| カテゴリ | 意味 | 主なボット |
|---|---|---|
| `training` | 学習用のクローラー | GPTBot, ClaudeBot, CCBot, meta-externalagent, Amazonbot |
| `search` | AI 検索の索引 | OAI-SearchBot, Claude-SearchBot, PerplexityBot, MistralAI-Index, Meta-WebIndexer, Amzn-SearchBot |
| `user` | 利用者の依頼でその場で取得 | ChatGPT-User, Claude-User, Perplexity-User, MistralAI-User, meta-externalfetcher, Amzn-User, Google-Agent, DuckAssistBot |
| `search-engine` | 従来の検索エンジン | Googlebot, bingbot, Applebot |
| `other-bot` | その他のボット・ツール | OAI-AdsBot, GoogleOther, facebookexternalhit, curl, python-requests、表に無い「XxxBot/1.0」など |
| `human` | ブラウザ | 記録しない（suspicious のときだけ記録） |

- ブラウザの形（`Mozilla/` で始まる）をしていない UA は、名前が表に無くても `other-bot` にします（curl などのツール）
- ただし Android / iOS のネイティブアプリの通信（`Dalvik/`・`CFNetwork/… Darwin/`）は利用者の端末から来るので、人間として扱い記録しません
- `CUBOT` のような端末名を拾わないよう、「bot」の文字だけではボットと判定しません（`XxxBot/1.0` の形・`compatible; XxxBot` の形・`+https://…` の連絡先のどれかがあるとき）
- 判定に使うのは UA の先頭 512 文字だけです（極端に長い UA で処理に時間をかけさせないため）

判定表（`crawl-lib.mjs` の `BOTS`）は、各社の公式ドキュメントに載っている名前だけで作り、各行に出典 URL と確認日をコメントで書いています。

| 運営 | 出典（確認日 2026-12-04） | IP 範囲 |
|---|---|---|
| OpenAI | https://developers.openai.com/api/docs/bots | gptbot.json / searchbot.json / chatgpt-user.json / adsbot.json |
| Anthropic | https://support.claude.com/en/articles/8896518 | https://claude.com/crawling/bots.json（3 つのボットで共通） |
| Perplexity | https://docs.perplexity.ai/guides/bots | perplexitybot.json / perplexity-user.json |
| Mistral | https://docs.mistral.ai/robots | mistralai-index-ips.json / mistralai-user-ips.json |
| Meta | https://developers.facebook.com/docs/sharing/webmasters/web-crawlers | 公開なし → unknown |
| Amazon | https://developer.amazon.com/amazonbot | HTML のページでのみ公開 → kit では取得せず unknown |
| Common Crawl | https://commoncrawl.org/ccbot | ccbot.json |
| DuckDuckGo | https://duckduckgo.com/duckduckgo-help-pages/results/duckassistbot | duckassistbot.json |
| Google | https://developers.google.com/search/docs/crawling-indexing/google-common-crawlers ほか | common-crawlers.json / special-crawlers.json / user-triggered-agents.json |
| Microsoft | https://www.bing.com/webmasters/help/which-crawlers-does-bing-use-8c184ec0 | bingbot.json（Bingbot だけ） |
| Apple | https://support.apple.com/en-us/119829 | applebot.json |

入れていないもの:

- **Google-Extended / Applebot-Extended** … robots.txt で使う名前で、UA としては来ません（実際のアクセスは Googlebot / Applebot で来る）
- **Bytespider** … 公式ドキュメントを確認できなかったため、推測では足していません（来た場合は `other-bot` に入ります）
- **CCBot** を `training` にしているのは kit の判断です。公式は「誰でも使える公開データセット」とだけ書いていますが、そのデータセットが AI の学習に広く使われているためです

### 名乗りの検証（verified / unverified / unknown）

UA は誰でも名乗れるので、各社が公開している IP 範囲（`crawl-ranges.json`）と照合します（IPv4 / IPv6 とも kit 内で実装）。

| 結果 | 意味 |
|---|---|
| `verified`（確認済み） | 名乗りどおりの会社の IP 範囲から来た |
| `unverified`（範囲外） | 名乗っているが IP が範囲の外。偽装の可能性（範囲が古いと正規のものも混じる） |
| `unknown`（範囲非公開） | その会社が機械可読な IP 範囲を公開していない |

**UA は偽装できるので、`verified` 以外は参考値です。** 件数を見るときは「確認済み」の列を基準にしてください。

Cloudflare は確認済みボットの情報を `request.cf.botManagement.verifiedBot` / `request.cf.verifiedBotCategory` で渡しますが、
公式ドキュメントで **Enterprise プランの Bot Management が必要**（`botManagement` は「Bot Management を使っているときだけ設定される」）と確認したため、kit では使っていません。

### suspicious と disallowed

- `suspiciousPaths`（`/.env` `/.git` `/wp-admin` など）へのアクセスは、**UA に関係なく**記録します。パスのどこかに項目が現れ、直後が終わり・`/`・`.`・`-`・`_` なら一致します（`/.env` は `/.env.local` `/api/.env` に一致し、`/.envoy` には一致しない）
- `disallowPaths` にボットが来たら `disallowed` の印を付けます。GEO Kit の `geo.config.json` の `aiCrawlers.disallowPaths` と同じ値を入れてください（robots.txt の Disallow と同じ前方一致）
  - ChatGPT-User など `user` のボットは「利用者の依頼なので robots.txt が適用されない場合がある」と各社が明記しています。disallowed に出ても規約違反とは限りません

### 自分の監視を記録しない（`ignoreBots`）

死活監視など、自分で動かしているボットが毎回記録されるのを止めるには、ダッシュボードに出るボット名を `ignoreBots` に入れます。

```json
"ignoreBots": ["watchdog"]
```

- 判定したボット名（ダッシュボードの「ボット」の欄の名前）と、大文字小文字を区別せずに**完全一致**したものだけを外します。
  UA が `watchdog (+https://github.com/…)` なら、ボット名は `watchdog` です
- **`suspiciousPaths` へのアクセスは、`ignoreBots` のボットでも記録します。** UA は誰でも名乗れるので、監視の名前を名乗ってスキャンしても記録から消えないようにしています
- 外したリクエストは、記録の上限（`rateLimit`）の数え上げにも入りません
- GPTBot など表にあるボットの名前も書けますが、そのボットの訪問は一切見えなくなります。外すのは自分の監視だけにしてください

## 組み込み方（Cloudflare Workers）

1. `crawl-lib.mjs` `crawl-worker.mjs` `crawl-ranges.mjs` `crawl-ranges.json` `crawl.config.json` `schema.sql` `LICENSE`（TypeScript なら `*.d.mts` も）を `crawl/` などにコピー
2. `crawl.config.json` を編集（`siteId` は必ず変える）
3. 既存の fetch を `withCrawlLog` で包む

```js
import crawlConfig from "./crawl/crawl.config.json";
import { withCrawlLog, withCrawlScheduled } from "./crawl/crawl-worker.mjs";

export default {
  fetch: withCrawlLog(crawlConfig, (request, env, ctx) => {
    // 既存の処理（例: 静的アセット）
    return env.ASSETS.fetch(request);
  }),
  scheduled: withCrawlScheduled(crawlConfig), // 保持期間の削除と Discord のまとめ
};
```

Hono の場合は `fetch: withCrawlLog(crawlConfig, app.fetch)` です。既存の `scheduled` があれば `withCrawlScheduled(crawlConfig, 既存の scheduled)` で、kit の処理のあとに呼びます。

- 応答はハンドラーが返したものを**そのまま**返します（本文・ステータス・ヘッダーに触れない）
- 記録は `ctx.waitUntil` で応答のあとに行います。記録に失敗しても応答には影響せず、`console.error` に出るだけです
- ハンドラーが例外を投げた場合はそのまま投げ直します（記録は status 500 として残す）
- 保存するのはパスだけで、クエリ文字列とフラグメント（`?…` `#…`）は保存しません（トークンやメールアドレスが入っていることがあるため）。
  `withCrawlLog` は `URL.pathname` を使い、`buildRecord` を直接呼んだ場合も `?` `#` 以降を落とします
- 生の User-Agent は保存しません。保存するのは判定したボット名（表の名前か、英数字と `. _ -` だけに絞った名前）です
- IP は IP アドレスとして正しい形のときだけ、国（`request.cf.country`）は 2 文字のコードのときだけ保存します
- 設定に誤りがあると、起動時（`wrangler dev` の時点）にエラーになります

### GEO Kit と重ねる

```js
import geoConfig from "./geo/geo.config.json";
import crawlConfig from "./crawl/crawl.config.json";
import { withGeo } from "./geo/geo-worker.mjs";
import { withCrawlLog } from "./crawl/crawl-worker.mjs";

export default { fetch: withCrawlLog(crawlConfig, withGeo(geoConfig, app.fetch)) };
```

`withCrawlLog` を外側にすると、`withGeo` が返す `/llms.txt` `/robots.txt` `/sitemap.xml` も記録されます。
読まれたかどうかはダッシュボードの「llms.txt・robots.txt・sitemap.xml を読んだボット」で見られます（対象は `watchFiles`）。

### ⚠ 静的アセットを使う場合は `run_worker_first` が必要

Workers の静的アセットは、ファイルに一致したリクエストを **Worker を通さずに直接返します**（既定の動作）。
そのままだと、`index.html` や `llms.txt` を読みに来たボットは記録されません。記録したいパスを Worker 経由にしてください。

```jsonc
// wrangler.jsonc
{
  "assets": {
    "directory": "./public",
    "binding": "ASSETS",
    // ボットに読まれたいページと、AI 向けのファイルだけ Worker を通す
    "run_worker_first": ["/", "/about", "/llms.txt", "/llms-full.txt", "/robots.txt", "/sitemap.xml"]
  }
}
```

- `run_worker_first: true` にすると全部を記録できますが、**JS・CSS・画像も含めたすべてのリクエストが Worker の実行になり**、リクエスト数（課金・無料枠）が増えます。
  静的アセットだけで返るリクエストは無料・無制限ですが、Worker を通したリクエストは Workers の料金の対象です
- 公式ドキュメントによると、無料プランで上限を超えた場合、`run_worker_first` に一致したリクエストは**アセットに切り替わらず 429 になります**。`true` にするなら、`"!/assets/*"` のような除外パターンで画像などを外すのがおすすめです（配列は最大 100 件）
- アセットに無いパス（`/.env` などのスキャン）は、もともと Worker に届くので記録されます。ただし `not_found_handling: "single-page-application"` でブラウザのページ遷移（`Sec-Fetch-Mode: navigate`）として来たものは Worker を通りません

### GitHub Pages だけの配信では記録できない

GitHub Pages はサーバー側でコードを動かせず、アクセスの記録も取り出せません。JavaScript で記録する方法（アクセス解析のタグ）は、
**AI クローラーの多くが JavaScript を実行しない**ため、肝心のボットが記録されません（人間のアクセスしか残らない）。
記録したいサイトは、Cloudflare Workers（静的アセット）に移すか、Cloudflare のプロキシの前に Worker を置いてください。

## D1 の準備（本番）

D1 が無い場合も動きます（記録は `console` に1行ずつ出るだけで、ダッシュボードは「保存先なし」と表示）。
以下のうち `d1 create`・`--remote`・`secret put` は、**本番の Cloudflare アカウントを変更します。**先に `--local` で確かめてください。

```bash
# 1. D1 を作る（複数のアプリで 1 つを共有してもよい。siteId で区別する）
npx wrangler d1 create crawl-log
#    → 出力された database_id を wrangler.jsonc の d1_databases に書く（binding は CRAWL_DB）

# 2. テーブルを作る（schema.sql をマイグレーションとしてコピーして適用）
mkdir -p migrations && cp crawl/schema.sql migrations/0001_crawl_kit.sql
npx wrangler d1 migrations apply crawl-log --local    # ローカルで確認
npx wrangler d1 migrations apply crawl-log --remote   # 本番

# 3. ダッシュボードのパスワード（16 文字以上。ランダムな値を推奨）
npx wrangler secret put CRAWL_TOKEN

# 4. （任意）Discord に前日のまとめを送る
npx wrangler secret put CRAWL_DISCORD_WEBHOOK
```

```jsonc
// wrangler.jsonc
{
  "d1_databases": [{ "binding": "CRAWL_DB", "database_name": "crawl-log", "database_id": "<d1 create の出力>" }],
  "triggers": { "crons": ["17 18 * * *"] } // crawl.config.json の cron と同じ値（UTC。日本時間 3:17）
}
```

- 1 つの D1 を複数のアプリで共有する場合、各アプリの `siteId` を変えてください。
  ダッシュボードに出るのは**既定では自分の siteId だけ**です（`dashboard.sites: "self"`）。ほかのアプリの分も見たいアプリだけ `"all"` にします（下の「複数アプリで D1 を共有するとき」）
- 保持期間（`retentionDays`）を過ぎた行は、cron で**自分の siteId の行だけ**消します（上限の数え上げ・超過の件数の古い行も消します）
- **0.4.1 から更新する場合**: 0.5.0 もテーブルは変わりません（マイグレーション不要。ファイルを丸ごと差し替える）。
  Discord の前日のまとめに、名乗りの検証（確認済み・範囲外・範囲非公開）の件数が増えます（下の「Discord への前日のまとめ」）
- **0.4.0 から更新する場合**: 0.4.1 もテーブルは変わりません（ファイルを丸ごと差し替える）。
  `Bytespider` のようにバージョンも連絡先の URL も名乗らないボットが、新しく `other-bot` として記録されるようになります
- **0.3.0 から更新する場合**: 0.4.0 もテーブルは変わりません（マイグレーション不要。ファイルを丸ごと差し替える）。
  上限の数え方が変わります（IPv6 は /64 ごと・サイト全体の上限・続けて超えた分は D1 に書かない。下の「記録の上限」）
- **0.2.0 から更新する場合**: 0.3.0 は設定 `ignoreBots` を足しただけで、テーブルは変わりません（マイグレーション不要。ファイルを丸ごと差し替える）
- **0.1.0 から更新する場合**: 0.2.0 で上限用のテーブル（`crawl_rate` / `crawl_dropped`）が増えました。`schema.sql` は何度流しても同じ結果になるので、
  `cp crawl/schema.sql migrations/0002_crawl_kit_0_2_0.sql` として、次のマイグレーションに適用してください（無いと記録が失敗し、`console.error` に出ます）
- ローカル開発の `CRAWL_TOKEN` は `.dev.vars` に書きます（`.gitignore` に `.dev.vars*` があることを確認）

## ダッシュボード

`GET /__crawl`（`dashboard.path`）を開くと、Basic 認証のあとで一覧が出ます。スマホでも見られます。

- ユーザー名は何でもよく、パスワードがシークレット `CRAWL_TOKEN` です（比較は時間一定）
- **`http://` で開くと、パスワードを聞く前に `https://` へ移します**（308。パスワードが平文で流れないように）。`localhost` / `127.0.0.1` / `[::1]` / `*.localhost` は `http://` のままです（ローカル開発）
- `https://` のダッシュボードの応答には `Strict-Transport-Security: max-age=31536000` を付けます。**このホスト全体**（サブドメインは含まない）で、ブラウザが以後 1 年間 `http://` を `https://` に読み替えます
- **誤ったパスワードを送ったリクエストは suspicious として記録します**（パス・IP・UA 由来のボット名・ステータス 401）。総当たりはダッシュボードの「脆弱性スキャン」に出ます。
  パスワードを送っていないリクエスト（ブラウザが最初に開いたとき）と、ダッシュボードが無効（404）のときは記録しません
- **`CRAWL_TOKEN` が未設定、または 16 文字未満の場合、ダッシュボードは 404 を返します**（ダッシュボードがあることも見せない）。
  16 文字未満のときは、総当たりで破られやすいので無効にしたうえで `console.error` に理由を出します。ランダムな 32 文字程度を推奨します
  （例: `node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))" | npx wrangler secret put CRAWL_TOKEN`）
- 応答には `X-Robots-Tag: noindex, nofollow` と `Cache-Control: no-store` を付けます
- 絞り込み: `?days=1|7|30|90`（既定 7。`retentionDays` を超えない）・`&category=training` など。
  `&site=<siteId>`（`*` で全サイト）は `dashboard.sites: "all"` のときだけ効きます
- `?format=json` で同じ集計を JSON で返します
- 日別件数の日付の区切りは `dashboard.utcOffsetMinutes`（既定 540 = 日本時間）
- 総当たりへの回数制限は kit では行いません。Cloudflare の Rate limiting rules でダッシュボードのパスを制限するとより安全です
- 画面に出す値（パス・ボット名・IP・国・siteId など、外から来た値）は、すべて HTML エスケープしています。
  応答の `Content-Security-Policy` は `default-src 'none'`（スクリプトは自前のものも含めて一切動かない）です

### 複数アプリで D1 を共有するとき（`dashboard.sites`）

| 値 | ダッシュボードに出るもの |
|---|---|
| `"self"`（既定） | 自分の `siteId` の記録だけ。`?site=` を付けても無視し、ほかのアプリの siteId の一覧も出しません |
| `"all"` | 既定は自分の siteId。「サイト」の選択肢（`?site=<siteId>` / `*`）で、同じ D1 のほかのアプリも見られます |

ダッシュボードのパスワードはアプリごとの `CRAWL_TOKEN` です。`"all"` にしたアプリのパスワードを知っている人は、同じ D1 の全アプリの記録（ボットと suspicious の IP を含む）を見られます。

### 記録の上限（洪水対策・`rateLimit`）

大量のスキャンや 1 つのボットの連続アクセスで、D1 が埋まったり D1 の書き込み件数（無料枠はアカウント全体で 1 日 10 万行）を使い切ったりしないよう、上限をかけます。

| 設定 | 既定 | 数え方 |
|---|---|---|
| `rateLimit.perMinute` | 30 | 同じ siteId・同じ IP・同じカテゴリで、その 1 分（UTC の分）に来た回数。超えた分は記録しない |
| `rateLimit.perDay` | 1000 | 同じ siteId・同じ IP・同じカテゴリで、その日（`utcOffsetMinutes` の日付）に記録した件数。達したらその日はもう記録しない |
| `rateLimit.sitePerDay` | 10000 | 同じ siteId 全体で、その日に記録した件数。達したらその日はもう記録しない（D1 で数える） |
| `rateLimit.sitePerMinute` | 300 | 1 つの Worker インスタンスが 1 分に D1 へ書き込む回数。超えた分は書かない（インスタンスの中で数える） |

- **IPv6 は /64 ごとに数えます。** 1 台の機械が /64 の中でアドレスをいくらでも変えられるためです（記録する IP はアドレスそのまま。`crawl_dropped` の IP は `2001:db8:0:1::/64` の形）
- **IP を変えながらの大量アクセスは、サイト全体の上限（`sitePerDay` / `sitePerMinute`）で止まります。** そのあいだは正規のボットも記録されません。
  `sitePerDay` に達した日は、ダッシュボードに知らせが出ます（JSON の `siteFullDays`。数え上げは 2 日分しか残らないので今日と昨日だけ）
- 上限を超えた分は行を作らず、`crawl_dropped` に「日付・IP・カテゴリごとの件数」だけを数えます。ダッシュボードの「上限を超えて記録しなかった分」と JSON の `dropped` に出ます
- **D1 に書く前に、Worker のインスタンスの中で上限を判定します。** 同じ IP が上限を超えたら、最初の 1 回だけ D1 に書いて超過として数え、続きは D1 に書きません。
  `sitePerDay` に達したと分かったインスタンスは、その日はもう D1 に書きません。このため **`dropped` の件数は実際より少なく出ます（「少なくとも」の数）**
- 数え上げ・記録・超過の件数は、D1 の 1 回の batch（トランザクション）で行います（大量の攻撃そのものは、Cloudflare の WAF・Rate limiting rules で止めてください）
- `options.store` で差し替えた保存先にも、インスタンスの中での判定は効きます（`rateLimit: false` で無効）
- D1 が無い（console に出すだけの）ときは、インスタンスの中での判定だけになります（インスタンスごとに別に数えるので目安です）
- `"rateLimit": false` で上限をなくせます。応答には一切影響しません（上限を超えても、ハンドラーの応答をそのまま返します）

### Discord への前日のまとめ（任意）

シークレット `CRAWL_DISCORD_WEBHOOK` があれば、cron のたびに前日（`utcOffsetMinutes` の日付）の件数をまとめて送ります。

- 送るのはカテゴリ別・ボット別の件数と、名乗りの検証の件数・llms.txt などの読まれた回数・unverified / disallowed / suspicious の件数だけです。パス（外から送られてくる文字列）は送りません
- IP 範囲が公開されているボットは、件数に内訳を付けます（`GPTBot 2（確認済み 1・範囲外 1）`）。範囲が無いボットは件数だけです
- カテゴリの行の次に、全ボットの合計を `名乗りの検証: 確認済み 4 / 範囲外 1 / 範囲非公開 4` の形で出します（0 の項目は出さず、全部 0 なら行ごと出しません）
- ⚠ の行の「範囲外」はボット別の集計の合計（正確な件数）です。disallowed / suspicious は一覧の件数で、50 件で頭打ちです
- 1 通は 2000 字以内に収めます（超える分は切り詰め）。`` ` `` と `@` は取り除きます

```
**my-app** のクローラー記録（2026-12-13）: 合計 14 件
学習用 6 / AI 検索 3 / その他のボット 5
名乗りの検証: 確認済み 4 / 範囲外 1 / 範囲非公開 4
ボット: node 5, meta-externalagent 4, OAI-SearchBot 3（確認済み 3）, GPTBot 2（確認済み 1・範囲外 1）
⚠ 範囲外 1
```
- URL が Discord の webhook（`https://discord.com/api/webhooks/...`）でなければ送りません。`@everyone` などで通知が飛ばないようにしています

## 設定（crawl.config.json）

| 項目 | 既定 | 内容 |
|---|---|---|
| `siteId` | （必須） | アプリの名前。1 つの D1 を複数アプリで共有するときの区別（英数字・`. _ -`） |
| `retentionDays` | 90 | 保持日数。cron で過ぎた行を消す |
| `storage.binding` | `CRAWL_DB` | D1 の binding 名。無ければ console に出すだけ |
| `dashboard.path` | `/__crawl` | ダッシュボードのパス（記録しない） |
| `dashboard.utcOffsetMinutes` | 540 | 日別集計・Discord・1 日の上限の日付の時差 |
| `dashboard.sites` | `"self"` | ダッシュボードに出すサイト。`"self"` は自分の siteId だけ、`"all"` は同じ D1 のほかのアプリも |
| `rateLimit` | `{ "perMinute": 30, "perDay": 1000, "sitePerDay": 10000, "sitePerMinute": 300 }` | 記録の上限（上の「記録の上限」）。`false` で無効 |
| `ignorePaths` | favicon など | 記録しないパス（完全一致。`/` で終わる項目は前方一致）。`suspiciousPaths` に一致するものは記録する（`/assets/.env` など） |
| `ignoreBots` | なし | 記録しないボット（ボット名と完全一致。大文字小文字は区別しない）。`suspiciousPaths` へのアクセスは記録する |
| `suspiciousPaths` | なし | UA に関係なく記録するパス。サンプルに代表的なものを入れてあります |
| `disallowPaths` | なし | ボットが来たら disallowed の印。geo.config.json の `aiCrawlers.disallowPaths` と同じ値 |
| `watchFiles` | robots.txt / llms.txt / llms-full.txt / sitemap.xml | 読まれたかを一覧にするファイル |
| `cron` | なし | この値の cron のときだけ定期処理を動かす（省略時はすべての cron で動く） |

## 知っておくこと

- **Google AI Overviews は区別できません。** AI Overviews は Google 検索の一部で、Google は AI Overviews 専用の UA を公開していません。
  ページを読みに来るのは通常の Googlebot なので、その 1 件が検索の索引用か AI Overviews 用かは分かりません
  （Google-Extended は「HTTP リクエストの UA を持たず、既存の Google の UA で取得する」と公式に書かれた robots.txt 用の名前で、アクセスには現れません）
- **UA は偽装できます。** `verified` 以外の件数は参考値です
- **`crawl-ranges.json` は古くなります。** 各社は IP 範囲をときどき変えます。古いままだと正規のクローラーが `unverified` になり、`verified` が減ります。
  月に 1 回ほど更新してコミットしてください

  ```bash
  node crawl/crawl-ranges.mjs crawl/crawl-ranges.json   # 取得して書き出す（失敗した会社の分は前回の分を残し ⚠）
  node crawl/crawl-ranges.mjs crawl/crawl-ranges.json --check   # ネットワークなしで形式だけ確かめる（テスト・CI 用）
  ```

  広すぎる範囲（IPv4 は /16、IPv6 は /32 より広いもの）は、取得元の誤りとみなして取り込みません（その会社の分は前回のまま）。
  取得日から 60 日を過ぎると `--check` が ⚠ を出します
- 記録の対象は Worker を通ったリクエストだけです（上の `run_worker_first` を参照）
- 記録するたびに D1 に書き込みます（上限の数え上げを含め、1 リクエストで数行）。ボットの多いサイトでは D1 の書き込み件数（無料枠）に注意してください。
  書き込みの上限は `rateLimit.sitePerDay` / `sitePerMinute` で決まります

## 保存先のアダプター

保存先は `withCrawlLog(config, handler, { store: (env) => ストア })` で差し替えられます。ストアは次の形のオブジェクトです（型は `crawl-worker.d.mts` の `CrawlStore`）。

```js
{
  kind: "analytics-engine",
  async write(row, { config, now, verdict }) { /* 1 件書く。{ siteFull: true } を返すと、そのインスタンスはその日もう書かない */ },
  summary: null,            // 集計できない保存先は null（ダッシュボードは「保存先なし」）
  async purge(site, before, { config, now }) { return 0; },
}
```

D1 用の `createD1Store(db)` と、console 用の `createConsoleStore()` を同梱しています。Analytics Engine などは、必要になったら kit 側に足します。

## kit 自体の開発

```bash
npm test   # node --test（依存なし）

# ローカルで動かす（example/）
cd example
node -e "require('fs').writeFileSync('.dev.vars','CRAWL_TOKEN='+require('crypto').randomBytes(24).toString('base64url')+'\n')"
npx wrangler d1 execute CRAWL_DB --local --file=../schema.sql
npx wrangler dev --test-scheduled
curl -A "GPTBot/1.4" http://localhost:8787/          # unverified として記録される（ローカルの IP は範囲外）
curl -u "crawl:<.dev.vars の値>" "http://localhost:8787/__crawl?format=json"
curl "http://localhost:8787/__scheduled?cron=17+18+*+*+*"   # cron を手で動かす
```

## ライセンス

[MIT](LICENSE)
