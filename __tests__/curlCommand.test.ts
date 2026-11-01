/**
 * Tests for utils/curlCommand.ts
 * @vitest-environment node
 */

import { describe, it, expect } from "vitest";
import { buildCurlCommand } from "@/utils/curlCommand";
import type { EntryRecord } from "@/types/har";

function makeEntry(overrides: Partial<EntryRecord> = {}): EntryRecord {
  return {
    url: "https://api.example.com/v1/users",
    method: "GET",
    status: 200,
    statusText: "OK",
    contentType: "application/json",
    contentMimeType: "application/json",
    headerContentType: "application/json",
    contentTypeFromHeader: false,
    contentTypeSourcesAgree: true,
    contentSize: 0,
    bodySize: 0,
    time: 50,
    timings: { send: 1, wait: 40, receive: 9 },
    harFileName: "a.har",
    harFileIndex: 0,
    requestHeaders: [],
    responseHeaders: [],
    requestCookies: [],
    responseCookies: [],
    serverIPAddress: "",
    userAgent: "",
    indexInFile: 0,
    startedDateTime: "2025-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("buildCurlCommand", () => {
  it("GET produces curl without -X flag", () => {
    const cmd = buildCurlCommand(makeEntry());
    expect(cmd).toMatch(/^curl\s/);
    expect(cmd).not.toContain("-X GET");
  });

  it("non-GET includes -X METHOD", () => {
    expect(buildCurlCommand(makeEntry({ method: "POST" }))).toContain("-X POST");
    expect(buildCurlCommand(makeEntry({ method: "DELETE" }))).toContain("-X DELETE");
  });

  it("URL is single-quoted at the end", () => {
    const cmd = buildCurlCommand(makeEntry());
    expect(cmd).toMatch(/'https:\/\/api\.example\.com\/v1\/users'$/);
  });

  it("URL with & in query string is single-quoted (shell safe)", () => {
    const entry = makeEntry({ url: "https://api.example.com/v1/x?a=1&b=2" });
    const cmd = buildCurlCommand(entry);
    expect(cmd).toContain("'https://api.example.com/v1/x?a=1&b=2'");
  });

  it("emits -H for each request header", () => {
    const entry = makeEntry({
      requestHeaders: [
        { name: "Authorization", value: "Bearer token123" },
        { name: "Content-Type", value: "application/json" },
      ],
    });
    const cmd = buildCurlCommand(entry);
    expect(cmd).toContain("-H 'Authorization: Bearer token123'");
    expect(cmd).toContain("-H 'Content-Type: application/json'");
  });

  it("skips Host, Content-Length, Transfer-Encoding, Connection headers", () => {
    const entry = makeEntry({
      requestHeaders: [
        { name: "Host", value: "api.example.com" },
        { name: "content-length", value: "42" },
        { name: "Transfer-Encoding", value: "chunked" },
        { name: "Connection", value: "keep-alive" },
        { name: "Accept", value: "*/*" },
      ],
    });
    const cmd = buildCurlCommand(entry);
    expect(cmd).not.toContain("Host:");
    expect(cmd).not.toContain("content-length:");
    expect(cmd).not.toContain("Transfer-Encoding:");
    expect(cmd).not.toContain("Connection:");
    expect(cmd).toContain("-H 'Accept: */*'");
  });

  it("adds --compressed when Accept-Encoding is present", () => {
    const entry = makeEntry({
      requestHeaders: [
        { name: "Accept-Encoding", value: "gzip, deflate, br" },
      ],
    });
    expect(buildCurlCommand(entry)).toContain("--compressed");
  });

  it("does not add --compressed when Accept-Encoding is absent", () => {
    expect(buildCurlCommand(makeEntry())).not.toContain("--compressed");
  });

  it("appends a NOTE comment for POST (body not captured)", () => {
    const cmd = buildCurlCommand(makeEntry({ method: "POST" }));
    expect(cmd).toContain("# NOTE:");
    expect(cmd).toContain("request body not captured");
  });

  it("does not append NOTE for GET", () => {
    expect(buildCurlCommand(makeEntry())).not.toContain("# NOTE:");
  });

  it("single-quotes a header value containing a single-quote", () => {
    const entry = makeEntry({
      requestHeaders: [
        { name: "X-Custom", value: "it's here" },
      ],
    });
    const cmd = buildCurlCommand(entry);
    // Value with ' should be escaped as '\''
    expect(cmd).toContain("'X-Custom: it'\\''s here'");
  });
});
