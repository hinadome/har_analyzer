/**
 * @vitest-environment node
 */
import { describe, it, expect } from "vitest";
import type { EntryRecord, HarAnalysis } from "@/types/har";
import {
  entryMatchesHost,
  filterAnalysesByHost,
  listHosts,
  recomputeAnalysisAggregates,
} from "@/utils/hostname";

function makeEntry(overrides: Partial<EntryRecord> = {}): EntryRecord {
  return {
    harFileIndex: 0,
    harFileName: "a.har",
    indexInFile: 0,
    url: "https://api.example.com/v1",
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
    time: 50,
    timings: { send: 1, wait: 40, receive: 9 },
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

function makeAnalysis(
  entries: EntryRecord[],
  fileIndex = 0,
  fileName = "a.har",
): HarAnalysis {
  return recomputeAnalysisAggregates(
    {
      fileName,
      fileIndex,
      totalRequests: 0,
      totalContentSize: 0,
      statusCodeCounts: {},
      methodCounts: {},
      contentTypeCounts: {},
      contentSizeBucketCounts: {},
      serverIPCounts: {},
      uniqueUrlCount: 0,
      entries: [],
    },
    entries.map((e, i) => ({
      ...e,
      harFileIndex: fileIndex,
      harFileName: fileName,
      indexInFile: i,
    })),
  );
}

describe("entryMatchesHost", () => {
  it("matches exact host including port", () => {
    expect(
      entryMatchesHost(
        makeEntry({ url: "http://localhost:3000/x" }),
        "localhost:3000",
      ),
    ).toBe(true);
    expect(
      entryMatchesHost(
        makeEntry({ url: "http://localhost:3000/x" }),
        "localhost",
      ),
    ).toBe(false);
  });

  it("empty host matches all", () => {
    expect(entryMatchesHost(makeEntry(), "")).toBe(true);
  });
});

describe("listHosts", () => {
  it("unions hosts across files with counts", () => {
    const hosts = listHosts([
      makeAnalysis([
        makeEntry({ url: "https://api.example.com/a" }),
        makeEntry({ url: "https://cdn.example.com/b", indexInFile: 1 }),
      ]),
      makeAnalysis(
        [makeEntry({ url: "https://api.example.com/c", harFileIndex: 1 })],
        1,
        "b.har",
      ),
    ]);
    expect(hosts.map((h) => h.host)).toEqual([
      "api.example.com",
      "cdn.example.com",
    ]);
    expect(hosts[0].count).toBe(2);
    expect(hosts[1].count).toBe(1);
  });
});

describe("filterAnalysesByHost", () => {
  it("keeps file slots stable when only some files have the domain", () => {
    const analyses = [
      makeAnalysis([
        makeEntry({ url: "https://api.example.com/a" }),
        makeEntry({ url: "https://cdn.example.com/b", indexInFile: 1 }),
      ]),
      makeAnalysis(
        [makeEntry({ url: "https://cdn.example.com/c", harFileIndex: 1 })],
        1,
        "b.har",
      ),
    ];
    const filtered = filterAnalysesByHost(analyses, "api.example.com");
    expect(filtered).toHaveLength(2);
    expect(filtered[0].fileIndex).toBe(0);
    expect(filtered[1].fileIndex).toBe(1);
    expect(filtered[0].totalRequests).toBe(1);
    expect(filtered[0].entries[0].url).toContain("api.example.com");
    expect(filtered[1].totalRequests).toBe(0);
    expect(filtered[1].entries).toEqual([]);
    expect(filtered[1].fileName).toBe("b.har");
  });

  it("returns original reference when host is empty", () => {
    const analyses = [makeAnalysis([makeEntry()])];
    expect(filterAnalysesByHost(analyses, "")).toBe(analyses);
  });

  it("recomputes aggregates from remaining entries", () => {
    const filtered = filterAnalysesByHost(
      [
        makeAnalysis([
          makeEntry({
            url: "https://api.example.com/a",
            status: 200,
            contentSize: 10,
          }),
          makeEntry({
            url: "https://cdn.example.com/b",
            indexInFile: 1,
            status: 404,
            contentSize: 90,
          }),
        ]),
      ],
      "api.example.com",
    );
    expect(filtered[0].statusCodeCounts).toEqual({ 200: 1 });
    expect(filtered[0].totalContentSize).toBe(10);
    expect(filtered[0].uniqueUrlCount).toBe(1);
  });
});
