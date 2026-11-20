/**
 * Tests for utils/redirectAnalysis.ts
 * @vitest-environment node
 */

import { describe, it, expect } from "vitest";
import {
  isRedirectStatus,
  redirectUrlKey,
  resolveRedirectTarget,
  findRedirectFollowUp,
  analyzeFileRedirects,
  analyzeStoreRedirects,
  findChainForEntry,
  REDIRECT_PAIR_WINDOW_MS,
  type RedirectHop,
} from "@/utils/redirectAnalysis";
import type { EntryRecord, HarAnalysis, HarHeader } from "@/types/har";

function h(name: string, value: string): HarHeader {
  return { name, value };
}

function makeEntry(overrides: Partial<EntryRecord> = {}): EntryRecord {
  return {
    url: "https://a.example/start",
    method: "GET",
    status: 200,
    statusText: "OK",
    contentType: "text/html",
    contentMimeType: "text/html",
    headerContentType: "text/html",
    contentTypeFromHeader: false,
    contentTypeSourcesAgree: true,
    contentSize: 0,
    bodySize: 0,
    time: 40,
    timings: { send: 1, wait: 30, receive: 9 },
    harFileName: "t.har",
    harFileIndex: 0,
    indexInFile: 0,
    requestHeaders: [],
    responseHeaders: [],
    requestCookies: [],
    responseCookies: [],
    serverIPAddress: "",
    userAgent: "",
    startedDateTime: "2025-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeAnalysis(entries: EntryRecord[]): HarAnalysis {
  const withIndex = entries.map((e, indexInFile) => ({
    ...e,
    indexInFile,
    harFileIndex: 0,
  }));
  return {
    fileName: "t.har",
    fileIndex: 0,
    totalRequests: withIndex.length,
    totalContentSize: 0,
    statusCodeCounts: {},
    methodCounts: {},
    contentTypeCounts: {},
    contentSizeBucketCounts: {},
    serverIPCounts: {},
    uniqueUrlCount: withIndex.length,
    entries: withIndex,
  };
}

function hopFrom(entry: EntryRecord, indexInFile: number): RedirectHop {
  return {
    entry: { ...entry, indexInFile },
    indexInFile,
    targetUrl: resolveRedirectTarget(entry),
    isRedirect: isRedirectStatus(entry.status),
  };
}

describe("isRedirectStatus", () => {
  it("accepts 301/302/303/307/308", () => {
    for (const s of [301, 302, 303, 307, 308]) {
      expect(isRedirectStatus(s)).toBe(true);
    }
  });

  it("rejects 200, 304, 400", () => {
    expect(isRedirectStatus(200)).toBe(false);
    expect(isRedirectStatus(304)).toBe(false);
    expect(isRedirectStatus(400)).toBe(false);
  });
});

describe("redirectUrlKey", () => {
  it("drops fragment and trailing slash", () => {
    expect(redirectUrlKey("https://a.example/x/#frag")).toBe(
      "https://a.example/x",
    );
    expect(redirectUrlKey("https://a.example/x/")).toBe("https://a.example/x");
  });

  it("keeps query string", () => {
    expect(redirectUrlKey("https://a.example/x?q=1")).toBe(
      "https://a.example/x?q=1",
    );
  });
});

describe("resolveRedirectTarget", () => {
  it("prefers redirectURL over Location", () => {
    const e = makeEntry({
      status: 302,
      redirectURL: "https://a.example/from-field",
      responseHeaders: [h("Location", "https://a.example/from-header")],
    });
    expect(resolveRedirectTarget(e)).toBe("https://a.example/from-field");
  });

  it("uses Location when redirectURL empty", () => {
    const e = makeEntry({
      status: 302,
      redirectURL: "",
      responseHeaders: [h("Location", "https://a.example/next")],
    });
    expect(resolveRedirectTarget(e)).toBe("https://a.example/next");
  });

  it("resolves relative Location against request URL", () => {
    const e = makeEntry({
      url: "https://a.example/app/page",
      status: 302,
      responseHeaders: [h("Location", "/login")],
    });
    expect(resolveRedirectTarget(e)).toBe("https://a.example/login");
  });

  it("returns null when neither present", () => {
    expect(resolveRedirectTarget(makeEntry({ status: 302 }))).toBeNull();
  });
});

describe("findRedirectFollowUp", () => {
  it("links to the closest matching URL within the window", () => {
    const first = makeEntry({
      status: 302,
      responseHeaders: [h("Location", "https://a.example/b")],
      startedDateTime: "2025-01-01T00:00:00.000Z",
      indexInFile: 0,
    });
    const entries = [
      first,
      makeEntry({
        url: "https://a.example/b",
        status: 200,
        startedDateTime: "2025-01-01T00:00:00.050Z",
        indexInFile: 1,
      }),
      makeEntry({
        url: "https://a.example/b",
        status: 200,
        startedDateTime: "2025-01-01T00:00:05.000Z",
        indexInFile: 2,
      }),
    ];
    expect(findRedirectFollowUp(hopFrom(first, 0), entries, new Set())).toBe(
      1,
    );
  });

  it("returns null outside the time window", () => {
    const first = makeEntry({
      status: 302,
      responseHeaders: [h("Location", "https://a.example/b")],
      startedDateTime: "2025-01-01T00:00:00.000Z",
      indexInFile: 0,
    });
    const entries = [
      first,
      makeEntry({
        url: "https://a.example/b",
        status: 200,
        startedDateTime: new Date(
          Date.parse("2025-01-01T00:00:00.000Z") + REDIRECT_PAIR_WINDOW_MS + 1,
        ).toISOString(),
        indexInFile: 1,
      }),
    ];
    expect(
      findRedirectFollowUp(hopFrom(first, 0), entries, new Set()),
    ).toBeNull();
  });
});

describe("analyzeFileRedirects", () => {
  it("builds a multi-hop chain ending in 200", () => {
    const entries = [
      makeEntry({
        url: "https://a.example/start",
        status: 302,
        responseHeaders: [h("Location", "/mid")],
        startedDateTime: "2025-01-01T00:00:00.000Z",
        requestCookies: [],
        responseCookies: [{ name: "sid", value: "1" }],
      }),
      makeEntry({
        url: "https://a.example/mid",
        status: 301,
        method: "GET",
        responseHeaders: [h("Location", "https://b.example/end")],
        startedDateTime: "2025-01-01T00:00:00.100Z",
        requestCookies: [{ name: "sid", value: "1" }],
      }),
      makeEntry({
        url: "https://b.example/end",
        status: 200,
        startedDateTime: "2025-01-01T00:00:00.200Z",
        requestCookies: [{ name: "sid", value: "1" }],
      }),
    ];
    const report = analyzeFileRedirects(entries, 0, "t.har");
    expect(report.chains).toHaveLength(1);
    expect(report.chains[0].hops).toHaveLength(3);
    expect(report.chains[0].hops.map((x) => x.entry.status)).toEqual([
      302, 301, 200,
    ]);
    expect(report.chains[0].broken).toBe(false);
    expect(report.chains[0].deltas).toHaveLength(2);
    expect(report.chains[0].deltas[0].urlChanged).toBe(true);
    expect(
      report.chains[0].deltas[0].headerDiff.requestCookies.some(
        (d) => d.name === "sid" && d.kind === "added",
      ),
    ).toBe(true);
  });

  it("marks broken when follow-up is missing", () => {
    const entries = [
      makeEntry({
        status: 302,
        responseHeaders: [h("Location", "https://a.example/missing")],
      }),
    ];
    const report = analyzeFileRedirects(entries, 0, "t.har");
    expect(report.chains).toHaveLength(1);
    expect(report.chains[0].hops).toHaveLength(1);
    expect(report.chains[0].broken).toBe(true);
  });

  it("allows method change POST→GET across 302", () => {
    const entries = [
      makeEntry({
        url: "https://a.example/form",
        method: "POST",
        status: 302,
        responseHeaders: [h("Location", "https://a.example/done")],
        startedDateTime: "2025-01-01T00:00:00.000Z",
      }),
      makeEntry({
        url: "https://a.example/done",
        method: "GET",
        status: 200,
        startedDateTime: "2025-01-01T00:00:00.050Z",
      }),
    ];
    const report = analyzeFileRedirects(entries, 0, "t.har");
    expect(report.chains[0].hops).toHaveLength(2);
    expect(report.chains[0].deltas[0].methodChanged).toBe(true);
  });

  it("does not treat 304 as a redirect hop", () => {
    const report = analyzeFileRedirects(
      [makeEntry({ status: 304, statusText: "Not Modified" })],
      0,
      "t.har",
    );
    expect(report.hopCount).toBe(0);
    expect(report.chains).toHaveLength(0);
  });
});

describe("analyzeStoreRedirects / findChainForEntry", () => {
  it("indexes chains across files and finds by entry", () => {
    const a = makeAnalysis([
      makeEntry({
        status: 302,
        responseHeaders: [h("Location", "https://a.example/x")],
        startedDateTime: "2025-01-01T00:00:00.000Z",
      }),
      makeEntry({
        url: "https://a.example/x",
        status: 200,
        startedDateTime: "2025-01-01T00:00:00.020Z",
      }),
    ]);
    const report = analyzeStoreRedirects([a]);
    expect(report.chainCount).toBe(1);
    expect(findChainForEntry(report, 0, 0)?.hops).toHaveLength(2);
    expect(findChainForEntry(report, 0, 1)?.hops).toHaveLength(2);
    expect(findChainForEntry(report, 0, 99)).toBeNull();
  });
});
