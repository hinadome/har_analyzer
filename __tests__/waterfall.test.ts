import { describe, it, expect } from "vitest";
import type { EntryRecord, HarAnalysis } from "@/types/har";
import { buildWaterfall, parseStartMs } from "@/utils/waterfall";

function makeEntry(overrides: Partial<EntryRecord> = {}): EntryRecord {
  return {
    harFileIndex: 0,
    harFileName: "a.har",
    indexInFile: 0,
    url: "https://example.com/api",
    method: "GET",
    status: 200,
    statusText: "OK",
    contentType: "application/json",
    contentMimeType: "application/json",
    headerContentType: "application/json",
    contentTypeFromHeader: false,
    contentTypeSourcesAgree: true,
    contentSize: 100,
    bodySize: 100,
    time: 100,
    timings: { send: 1, wait: 50, receive: 10, dns: 5, connect: 10, ssl: 15 },
    startedDateTime: "2026-01-01T00:00:00.000Z",
    requestHeaders: [],
    responseHeaders: [],
    requestCookies: [],
    responseCookies: [],
    serverIPAddress: "",
    userAgent: "",
    ...overrides,
  };
}

function makeAnalysis(entries: EntryRecord[]): HarAnalysis {
  return {
    fileName: "a.har",
    fileIndex: 0,
    totalRequests: entries.length,
    totalContentSize: 0,
    statusCodeCounts: {},
    methodCounts: {},
    contentTypeCounts: {},
    contentSizeBucketCounts: {},
    serverIPCounts: {},
    uniqueUrlCount: entries.length,
    entries,
  };
}

describe("parseStartMs", () => {
  it("parses ISO timestamps", () => {
    expect(parseStartMs("2026-01-01T00:00:00.000Z")).toBe(
      Date.parse("2026-01-01T00:00:00.000Z"),
    );
  });

  it("returns null for invalid", () => {
    expect(parseStartMs("not-a-date")).toBeNull();
  });
});

describe("buildWaterfall", () => {
  it("orders by startedDateTime and positions on shared axis", () => {
    const model = buildWaterfall(
      makeAnalysis([
        makeEntry({
          startedDateTime: "2026-01-01T00:00:01.000Z",
          time: 500,
          indexInFile: 0,
          url: "https://example.com/second",
        }),
        makeEntry({
          startedDateTime: "2026-01-01T00:00:00.000Z",
          time: 2000,
          indexInFile: 1,
          url: "https://example.com/first",
        }),
      ]),
      0,
    );
    expect(model.rows).toHaveLength(2);
    expect(model.rows[0].entry.url).toContain("first");
    expect(model.rows[0].startOffsetMs).toBe(0);
    expect(model.rows[1].startOffsetMs).toBe(1000);
    expect(model.spanMs).toBeGreaterThanOrEqual(2000);
    expect(model.rows[0].phases.length).toBeGreaterThan(0);
  });

  it("filters by minMs and urlContains", () => {
    const model = buildWaterfall(
      makeAnalysis([
        makeEntry({ time: 100, url: "https://example.com/fast" }),
        makeEntry({
          time: 5000,
          indexInFile: 1,
          url: "https://example.com/api/slow",
          startedDateTime: "2026-01-01T00:00:01.000Z",
        }),
        makeEntry({
          time: 5000,
          indexInFile: 2,
          url: "https://cdn.example.com/img.png",
          startedDateTime: "2026-01-01T00:00:02.000Z",
        }),
      ]),
      0,
      { minMs: 3000, urlContains: "/api" },
    );
    expect(model.rows).toHaveLength(1);
    expect(model.rows[0].entry.url).toContain("/api/slow");
    expect(model.filteredOut).toBe(2);
  });

  it("respects row limit", () => {
    const entries = Array.from({ length: 5 }, (_, i) =>
      makeEntry({
        indexInFile: i,
        startedDateTime: `2026-01-01T00:00:0${i}.000Z`,
        time: 100,
      }),
    );
    const model = buildWaterfall(makeAnalysis(entries), 0, { limit: 2 });
    expect(model.rows).toHaveLength(2);
    expect(model.filteredOut).toBe(3);
  });

  it("handles empty analysis", () => {
    const model = buildWaterfall(makeAnalysis([]), 0);
    expect(model.rows).toHaveLength(0);
    expect(model.spanMs).toBe(1);
  });
});
