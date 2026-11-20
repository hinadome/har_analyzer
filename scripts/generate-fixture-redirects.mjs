/**
 * Generates sample-hars/fixture-redirects.har — intentional redirect chains
 * for the Redirects hub and entry-detail Redirect chain card.
 *
 * Run: node scripts/generate-fixture-redirects.mjs
 */
import { writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const HOST = "https://shop.example";
const AUTH = "https://auth.example";

function entry({
  iso,
  method = "GET",
  url,
  status = 200,
  statusText,
  time = 45,
  requestHeaders = [],
  responseHeaders = [],
  requestCookies = [],
  responseCookies = [],
  redirectURL = "",
  mimeType = "text/html",
  contentSize = 0,
  bodyText,
}) {
  const resolvedStatusText =
    statusText ??
    ({
      200: "OK",
      301: "Moved Permanently",
      302: "Found",
      303: "See Other",
      307: "Temporary Redirect",
      308: "Permanent Redirect",
    }[status] ?? String(status));

  return {
    startedDateTime: iso,
    time,
    request: {
      method,
      url,
      httpVersion: "HTTP/1.1",
      headers: requestHeaders,
      queryString: [],
      cookies: requestCookies,
      headersSize: 120,
      bodySize: method === "POST" ? 32 : 0,
    },
    response: {
      status,
      statusText: resolvedStatusText,
      httpVersion: "HTTP/1.1",
      headers: responseHeaders,
      cookies: responseCookies,
      content: {
        size: contentSize,
        mimeType,
        ...(bodyText !== undefined ? { text: bodyText } : {}),
      },
      redirectURL,
      headersSize: 100,
      bodySize: contentSize,
    },
    serverIPAddress: "203.0.113.10",
    timings: { send: 1, wait: Math.max(1, time - 6), receive: 5 },
  };
}

const entries = [
  // -------------------------------------------------------------------------
  // Chain A — multi-hop login: /start → /mid → auth.example/done (200)
  // Shows relative Location, Set-Cookie → Cookie, cross-origin hop, header Δ
  // -------------------------------------------------------------------------
  entry({
    iso: "2026-03-01T12:00:00.000Z",
    url: `${HOST}/start`,
    status: 302,
    time: 38,
    requestHeaders: [
      { name: "Accept", value: "text/html" },
      { name: "User-Agent", value: "fixture-redirects/1.0" },
    ],
    responseHeaders: [
      { name: "Location", value: "/mid" },
      {
        name: "Set-Cookie",
        value: "sid=abc123; Path=/; HttpOnly; SameSite=Lax",
      },
      { name: "Cache-Control", value: "no-store" },
      { name: "X-Request-Id", value: "redir-a1" },
    ],
    responseCookies: [{ name: "sid", value: "abc123" }],
    redirectURL: `${HOST}/mid`,
  }),
  entry({
    iso: "2026-03-01T12:00:00.080Z",
    url: `${HOST}/mid`,
    status: 301,
    time: 42,
    requestHeaders: [
      { name: "Accept", value: "text/html" },
      { name: "User-Agent", value: "fixture-redirects/1.0" },
      { name: "Cookie", value: "sid=abc123" },
      { name: "Referer", value: `${HOST}/start` },
    ],
    requestCookies: [{ name: "sid", value: "abc123" }],
    responseHeaders: [
      { name: "Location", value: `${AUTH}/done` },
      { name: "X-Request-Id", value: "redir-a2" },
    ],
    redirectURL: `${AUTH}/done`,
  }),
  entry({
    iso: "2026-03-01T12:00:00.160Z",
    url: `${AUTH}/done`,
    status: 200,
    time: 95,
    requestHeaders: [
      { name: "Accept", value: "text/html" },
      { name: "User-Agent", value: "fixture-redirects/1.0" },
      { name: "Cookie", value: "sid=abc123" },
      { name: "Referer", value: `${HOST}/mid` },
    ],
    requestCookies: [{ name: "sid", value: "abc123" }],
    responseHeaders: [
      { name: "Content-Type", value: "text/html; charset=utf-8" },
      { name: "X-Request-Id", value: "redir-a3" },
    ],
    mimeType: "text/html",
    contentSize: 48,
    bodyText: "<html><body>logged in</body></html>",
  }),

  // -------------------------------------------------------------------------
  // Chain B — POST form → 303 See Other → GET thank-you (method change)
  // -------------------------------------------------------------------------
  entry({
    iso: "2026-03-01T12:00:01.000Z",
    method: "POST",
    url: `${HOST}/checkout`,
    status: 303,
    time: 120,
    requestHeaders: [
      { name: "Accept", value: "text/html" },
      { name: "Content-Type", value: "application/x-www-form-urlencoded" },
      { name: "Origin", value: HOST },
      { name: "User-Agent", value: "fixture-redirects/1.0" },
    ],
    responseHeaders: [
      { name: "Location", value: `${HOST}/thank-you` },
      {
        name: "Set-Cookie",
        value: "order=ord-9; Path=/; Secure; SameSite=None",
      },
      { name: "X-Request-Id", value: "redir-b1" },
    ],
    responseCookies: [{ name: "order", value: "ord-9" }],
    redirectURL: `${HOST}/thank-you`,
  }),
  entry({
    iso: "2026-03-01T12:00:01.150Z",
    method: "GET",
    url: `${HOST}/thank-you`,
    status: 200,
    time: 55,
    requestHeaders: [
      { name: "Accept", value: "text/html" },
      { name: "User-Agent", value: "fixture-redirects/1.0" },
      { name: "Cookie", value: "order=ord-9" },
      { name: "Referer", value: `${HOST}/checkout` },
    ],
    requestCookies: [{ name: "order", value: "ord-9" }],
    responseHeaders: [
      { name: "Content-Type", value: "text/html; charset=utf-8" },
      { name: "X-Request-Id", value: "redir-b2" },
    ],
    mimeType: "text/html",
    contentSize: 40,
    bodyText: "<html><body>thanks</body></html>",
  }),

  // -------------------------------------------------------------------------
  // Chain C — broken: 302 with Location but no follow-up in the HAR
  // -------------------------------------------------------------------------
  entry({
    iso: "2026-03-01T12:00:02.000Z",
    url: `${HOST}/legacy`,
    status: 302,
    time: 30,
    requestHeaders: [
      { name: "Accept", value: "text/html" },
      { name: "User-Agent", value: "fixture-redirects/1.0" },
    ],
    responseHeaders: [
      { name: "Location", value: `${HOST}/gone-missing` },
      { name: "X-Request-Id", value: "redir-c1" },
    ],
    redirectURL: `${HOST}/gone-missing`,
  }),

  // -------------------------------------------------------------------------
  // Noise — unrelated 200 so the file looks like a normal capture
  // -------------------------------------------------------------------------
  entry({
    iso: "2026-03-01T12:00:03.000Z",
    url: `${HOST}/assets/app.css`,
    status: 200,
    time: 22,
    requestHeaders: [{ name: "Accept", value: "text/css" }],
    responseHeaders: [{ name: "Content-Type", value: "text/css" }],
    mimeType: "text/css",
    contentSize: 24,
    bodyText: "body{margin:0}",
  }),
];

const har = {
  log: {
    version: "1.2",
    creator: { name: "fixture-redirects", version: "1.0" },
    entries,
  },
};

const out = join(root, "sample-hars", "fixture-redirects.har");
writeFileSync(out, JSON.stringify(har, null, 2) + "\n");
console.log(`Wrote ${out} (${entries.length} entries)`);
