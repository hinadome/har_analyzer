import { describe, it, expect } from "vitest";
import type { EntryRecord, HarAnalysis, HarTimings } from "@/types/har";
import {
  DEFAULT_SLOW_MS,
  analyzeSlowStore,
  bottleneckLabel,
  classifyBottleneck,
  countSlowEntries,
  filterByBottleneck,
  flattenSlowEntries,
  isSlowEntry,
} from "@/utils/slowRequests";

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
    timings: { send: 1, wait: 50, receive: 10, dns: 0, connect: 0, ssl: 0 },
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
  return {
    fileName,
    fileIndex,
    totalRequests: entries.length,
    totalContentSize: entries.reduce((s, e) => s + e.contentSize, 0),
    statusCodeCounts: {},
    methodCounts: {},
    contentTypeCounts: {},
    contentSizeBucketCounts: {},
    serverIPCounts: {},
    uniqueUrlCount: entries.length,
    entries,
  };
}

describe("isSlowEntry", () => {
  it("uses strict greater-than threshold", () => {
    expect(isSlowEntry(makeEntry({ time: 3000 }), 3000)).toBe(false);
    expect(isSlowEntry(makeEntry({ time: 3000.1 }), 3000)).toBe(true);
    expect(isSlowEntry(makeEntry({ time: 2999 }), DEFAULT_SLOW_MS)).toBe(false);
  });
});

describe("classifyBottleneck", () => {
  it("flags TTFB when wait dominates", () => {
    const timings: HarTimings = {
      dns: 10,
      connect: 20,
      ssl: 30,
      send: 5,
      wait: 2800,
      receive: 50,
    };
    const r = classifyBottleneck(makeEntry({ timings, time: 2915 }));
    expect(r.bottleneck).toBe("ttfb");
    expect(r.dominantPhase).toBe("wait");
    expect(r.bottleneckShare).toBeGreaterThan(0.5);
  });

  it("flags receive when download dominates", () => {
    const r = classifyBottleneck(
      makeEntry({
        timings: { send: 1, wait: 100, receive: 4000, dns: 0, connect: 0, ssl: 0 },
        time: 4101,
      }),
    );
    expect(r.bottleneck).toBe("receive");
  });

  it("returns mixed when no phase ≥ 50%", () => {
    const r = classifyBottleneck(
      makeEntry({
        timings: {
          dns: 400,
          connect: 400,
          ssl: 400,
          send: 400,
          wait: 400,
          receive: 400,
        },
        time: 2400,
      }),
    );
    expect(r.bottleneck).toBe("mixed");
  });

  it("returns unknown for empty timings", () => {
    const r = classifyBottleneck(
      makeEntry({
        timings: { send: 0, wait: 0, receive: 0, dns: -1, connect: -1, ssl: -1 },
        time: 5000,
      }),
    );
    expect(r.bottleneck).toBe("unknown");
  });
});

describe("analyzeSlowStore", () => {
  it("collects slow entries across files and sorts by time desc", () => {
    const report = analyzeSlowStore(
      [
        makeAnalysis(
          [
            makeEntry({ time: 100, url: "https://a/fast" }),
            makeEntry({
              time: 5000,
              url: "https://a/slow",
              indexInFile: 1,
              timings: {
                send: 1,
                wait: 4500,
                receive: 100,
                dns: 0,
                connect: 0,
                ssl: 0,
              },
            }),
          ],
          0,
          "a.har",
        ),
        makeAnalysis(
          [
            makeEntry({
              time: 4000,
              url: "https://b/slow",
              harFileIndex: 1,
              harFileName: "b.har",
              timings: {
                send: 1,
                wait: 100,
                receive: 3500,
                dns: 0,
                connect: 0,
                ssl: 0,
              },
            }),
          ],
          1,
          "b.har",
        ),
      ],
      3000,
    );
    expect(report.slowCount).toBe(2);
    expect(report.minMs).toBe(3000);
    const flat = flattenSlowEntries(report);
    expect(flat[0].entry.time).toBe(5000);
    expect(flat[1].entry.time).toBe(4000);
    expect(report.bottleneckCounts.ttfb).toBe(1);
    expect(report.bottleneckCounts.receive).toBe(1);
  });

  it("scopes flatten to one file", () => {
    const report = analyzeSlowStore(
      [
        makeAnalysis([makeEntry({ time: 5000 })], 0, "a.har"),
        makeAnalysis(
          [
            makeEntry({
              time: 6000,
              harFileIndex: 1,
              harFileName: "b.har",
            }),
          ],
          1,
          "b.har",
        ),
      ],
      3000,
    );
    expect(flattenSlowEntries(report, 1)).toHaveLength(1);
    expect(flattenSlowEntries(report, 1)[0].fileIndex).toBe(1);
  });
});

describe("filterByBottleneck / countSlowEntries", () => {
  it("filters by bottleneck", () => {
    const report = analyzeSlowStore(
      [
        makeAnalysis([
          makeEntry({
            time: 5000,
            timings: {
              send: 1,
              wait: 4500,
              receive: 10,
              dns: 0,
              connect: 0,
              ssl: 0,
            },
          }),
          makeEntry({
            time: 5000,
            indexInFile: 1,
            timings: {
              send: 1,
              wait: 10,
              receive: 4500,
              dns: 0,
              connect: 0,
              ssl: 0,
            },
          }),
        ]),
      ],
      3000,
    );
    const rows = flattenSlowEntries(report);
    expect(filterByBottleneck(rows, "ttfb")).toHaveLength(1);
    expect(filterByBottleneck(rows, "all")).toHaveLength(2);
  });

  it("countSlowEntries matches report.slowCount", () => {
    const analyses = [
      makeAnalysis([
        makeEntry({ time: 100 }),
        makeEntry({ time: 4000, indexInFile: 1 }),
      ]),
    ];
    expect(countSlowEntries(analyses, 3000)).toBe(1);
    expect(analyzeSlowStore(analyses, 3000).slowCount).toBe(1);
  });
});

describe("bottleneckLabel", () => {
  it("returns readable labels", () => {
    expect(bottleneckLabel("ttfb")).toContain("TTFB");
    expect(bottleneckLabel("receive")).toContain("Receive");
  });
});
