import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

// The built Worker imports the runtime's "cloudflare:workers" module, which
// Node cannot load, so resolve it to an empty module.
register(
  `data:text/javascript,${encodeURIComponent(`
    export async function resolve(specifier, context, nextResolve) {
      return specifier === "cloudflare:workers"
        ? { url: "data:text/javascript,export%20{}", shortCircuit: true }
        : nextResolve(specifier, context);
    }
  `)}`,
);

const workerUrl = new URL("../dist/server/index.js", import.meta.url);
workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
const { default: worker } = await import(workerUrl.href);

const env = {
  ASSETS: {
    fetch: async () => new Response("Not found", { status: 404 }),
  },
};

const ctx = {
  waitUntil() {},
  passThroughOnException() {},
};

const BROWSER_USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

async function requestPage(headers = {}) {
  return worker.fetch(
    new Request("http://localhost/", {
      headers: {
        accept: "text/html",
        "user-agent": BROWSER_USER_AGENT,
        ...headers,
      },
    }),
    env,
    ctx,
  );
}

async function renderPage(headers = {}) {
  const response = await requestPage(headers);

  assert.equal(response.status, 200);
  assert.match(
    response.headers.get("content-type") ?? "",
    /^text\/html\b/i,
  );
  return response.text();
}

test("renders English when the browser does not request Chinese", async () => {
  const html = await renderPage();
  assert.match(html, /<html[^>]+lang=["']en["']/i);
  assert.match(html, /<title>At Hand — Compare Two Texts<\/title>/i);
  assert.match(
    html,
    /<meta(?=[^>]*\bname=["']description["'])(?=[^>]*\bcontent=["']Paste two texts and see exactly where they differ, line by line and word by word\. Runs entirely in your browser\.["'])[^>]*>/i,
  );
  assert.doesNotMatch(html, /\bname=["']codex-preview["']/i);
});

test("server-renders Chinese for a Chinese browser", async () => {
  const html = await renderPage({
    "accept-language": "zh-CN,zh;q=0.9,en;q=0.8",
  });

  assert.match(html, /<html[^>]+lang=["']zh-CN["']/i);
  assert.match(html, /<title>手边 · 文本对比<\/title>/i);
  assert.match(
    html,
    /<meta(?=[^>]*\bname=["']description["'])(?=[^>]*\bcontent=["']粘贴两段文本，逐行、逐词标出差异。全部在浏览器本地完成，内容不会上传。["'])[^>]*>/i,
  );
  assert.match(html, />文本对比</);
  assert.doesNotMatch(html, /<html[^>]+lang=["']en["']/i);
});

test("manual language cookie overrides the browser language", async () => {
  const html = await renderPage({
    "accept-language": "zh-CN,zh;q=0.9,en;q=0.8",
    cookie: "text-diff-tool-language=en",
  });

  assert.match(html, /<html[^>]+lang=["']en["']/i);
  assert.match(html, /<title>At Hand — Compare Two Texts<\/title>/i);
});

test("sends security headers that keep pasted text in the browser", async () => {
  const response = await requestPage();
  const policy = response.headers.get("content-security-policy") ?? "";

  assert.match(policy, /default-src 'self'/);
  assert.match(policy, /connect-src 'self' https:\/\/cloudflareinsights\.com;/);
  assert.match(policy, /script-src 'self' 'unsafe-inline' https:\/\/static\.cloudflareinsights\.com;/);
  assert.match(policy, /frame-ancestors 'none'/);
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("cache-control"), "private, no-cache");
  assert.match(response.headers.get("vary") ?? "", /Cookie/);
});

test("renders sharing metadata and structured data", async () => {
  // Crawlers ignore a canonical link outside <head>, so the metadata must not
  // be streamed into <body>.
  const [html] = (await renderPage()).split("</head>");

  assert.match(html, /<title>/);
  assert.match(html, /<link[^>]+rel="canonical"[^>]+href="https:\/\/diff\.hoshinoshion\.com\/?"/);
  assert.match(html, /<meta[^>]+property="og:image"[^>]+content="https:\/\/diff\.hoshinoshion\.com\/og-image\.png"/);
  assert.match(html, /<meta[^>]+name="twitter:card"[^>]+content="summary_large_image"/);
  assert.match(html, /<meta[^>]+name="theme-color"/);
  assert.match(await renderPage(), /application\/ld\+json/);
});

test("server-renders the saved color theme", async () => {
  const saved = await renderPage({ cookie: "text-diff-tool-palette=sage" });
  assert.match(saved, /<html[^>]+data-palette="sage"/);
  assert.match(saved, /<meta[^>]+name="theme-color"[^>]+content="#eff0ee"/);
  const unknown = await renderPage({ cookie: "text-diff-tool-palette=neon" });
  assert.match(unknown, /<html[^>]+data-palette="mauve"/);
});

test("server-renders the saved theme", async () => {
  assert.match(
    await renderPage({ cookie: "text-diff-tool-theme=dark" }),
    /<html[^>]+data-theme="dark"/,
  );
  assert.doesNotMatch(await renderPage(), /<html[^>]+data-theme=/);
});

test("controls stay disabled until the page hydrates", async () => {
  // Before React hydrates, buttons have no handlers and React overwrites
  // anything typed into the page, so a click on "Start over" used to be
  // silently lost on a slow load.
  const html = await renderPage();
  assert.match(html, /<main[^>]*\bdata-hydrated=["']false["']/i);

  const buttons = html.match(/<button\b[^>]*>/gi) ?? [];
  assert.ok(buttons.length >= 8, `expected the page's buttons, got ${buttons.length}`);
  for (const button of buttons) {
    assert.match(button, /\sdisabled(?:=["'][^"']*["'])?[\s>]/i, button);
  }

  // The editors only exist in the browser. Until then the text is read-only.
  const texts = html.match(/<div\b[^>]*\brole=["']textbox["'][^>]*>/gi) ?? [];
  assert.equal(texts.length, 2);
  for (const text of texts) assert.match(text, /\baria-readonly=["']true["']/i, text);
});

test("starts with two empty texts, a hint and an example on request", async () => {
  const html = await renderPage();
  assert.equal(html.match(/Paste text or drop a file…<\/span>/g)?.length, 2);
  assert.match(html, />See an example<\/button>/);
  assert.doesNotMatch(html.split("<script")[0], /Lemon Pound Cake/);
});
