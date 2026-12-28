import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

function pages(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    if (entry.name.startsWith(".")) return [];
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return pages(path);
    return path.endsWith(".html") ? [path] : [];
  });
}

test("all static pages have language, viewport, a main landmark, and valid local links", () => {
  const files = pages(".");
  assert.equal(files.length, 18);
  for (const path of files) {
    const html = readFileSync(path, "utf8");
    assert.match(html, /<html lang="en">/, path);
    assert.match(html, /<meta name="viewport"/, path);
    assert.match(html, /<main(?: |>)/, path);
    for (const [, href] of html.matchAll(/(?:href|src)="(\/(?!\/)[^"]*)"/g)) {
      assert.ok(statSync("." + href + (href.endsWith("/") ? "index.html" : "")).isFile(), `${path} ${href}`);
    }
  }
});

test("Cloudflare Pages policy prevents embedding and limits connections to NDC", () => {
  const headers = readFileSync("_headers", "utf8");
  assert.match(headers, /frame-ancestors 'none'/);
  assert.match(headers, /connect-src https:\/\/server\.nextdimensioncustoms\.in\s/);
});
