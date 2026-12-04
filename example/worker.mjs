// Crawl Kit の最小の組み込み例（ローカル確認用）。
// 本物のアプリでは、既存の fetch（Hono の app.fetch や env.ASSETS.fetch）を withCrawlLog で包む。
import crawlConfig from "../crawl.config.json" with { type: "json" };
import { withCrawlLog, withCrawlScheduled } from "../crawl-worker.mjs";

const config = { ...crawlConfig, siteId: "example-local" };

const PAGES = {
  "/": ["text/html; charset=utf-8", "<!DOCTYPE html><title>example</title><h1>Crawl Kit の例</h1>"],
  "/robots.txt": ["text/plain; charset=utf-8", "User-agent: *\nDisallow: /api/\n"],
  "/llms.txt": ["text/plain; charset=utf-8", "# example\n\n> Crawl Kit のローカル確認用\n"],
};

function app(request) {
  const { pathname } = new URL(request.url);
  const page = PAGES[pathname];
  if (!page) return new Response("Not Found", { status: 404 });
  return new Response(page[1], { headers: { "content-type": page[0] } });
}

export default {
  fetch: withCrawlLog(config, app),
  scheduled: withCrawlScheduled(config),
};
