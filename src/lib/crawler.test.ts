import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseHtmlToMarkdown, validatePublicUrl } from "./crawler.ts";

describe("validatePublicUrl", () => {
  it("normalizes bare domains to https", () => {
    const url = validatePublicUrl("example.com/docs");
    assert.equal(url.toString(), "https://example.com/docs");
  });

  it("blocks localhost and private IPs", () => {
    assert.throws(() => validatePublicUrl("http://localhost:3000"));
    assert.throws(() => validatePublicUrl("http://127.0.0.1:8080"));
    assert.throws(() => validatePublicUrl("http://192.168.1.1"));
  });

  it("blocks non-http protocols", () => {
    assert.throws(() => validatePublicUrl("file:///etc/passwd"));
  });
});

describe("parseHtmlToMarkdown", () => {
  it("strips boilerplate and extracts title, links, and markdown", () => {
    const html = `
      <html>
        <head>
          <title>Sample Product</title>
          <meta name="description" content="Clean AI tools" />
        </head>
        <body>
          <nav><a href="/home">Home</a></nav>
          <main>
            <h1>Sample Product</h1>
            <p>Build <strong>faster</strong> with <a href="/docs">Docs</a>.</p>
          </main>
          <footer>Copyright 2026</footer>
        </body>
      </html>
    `;
    const result = parseHtmlToMarkdown(html, new URL("https://example.com"));
    assert.equal(result.title, "Sample Product");
    assert.equal(result.description, "Clean AI tools");
    assert.match(result.markdown, /# Sample Product/);
    assert.match(result.markdown, /\*\*faster\*\*/);
    assert.doesNotMatch(result.markdown, /Copyright 2026/);
    assert.ok(result.wordCount > 0);
    assert.equal(result.links.length, 2);
  });
});
