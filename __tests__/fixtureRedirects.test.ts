/**
 * Integration coverage for sample-hars/fixture-redirects.har
 * @vitest-environment node
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";
import type { HarFile } from "@/types/har";
import { analyzeHar } from "@/utils/harParser";
import {
  analyzeStoreRedirects,
  findChainForEntry,
} from "@/utils/redirectAnalysis";

const fixturePath = join(process.cwd(), "sample-hars", "fixture-redirects.har");

function loadFixtureAnalysis() {
  const har = JSON.parse(readFileSync(fixturePath, "utf8")) as HarFile;
  return analyzeHar(har, "fixture-redirects.har", 0);
}

describe("sample-hars/fixture-redirects.har", () => {
  const analysis = loadFixtureAnalysis();
  const report = analyzeStoreRedirects([analysis]);

  it("loads with expected entry count", () => {
    expect(analysis.entries.length).toBe(7);
  });

  it("builds three redirect chains (complete, method-change, broken)", () => {
    expect(report.chainCount).toBe(3);
    expect(report.brokenCount).toBe(1);
    expect(report.hopCount).toBe(4); // 302, 301, 303, 302
  });

  it("chains login hop through relative Location to cross-origin final", () => {
    const start = analysis.entries.find((e) => e.url.endsWith("/start"));
    expect(start).toBeDefined();
    const chain = findChainForEntry(
      report,
      0,
      start!.indexInFile,
    );
    expect(chain?.hops.map((h) => h.entry.status)).toEqual([302, 301, 200]);
    expect(chain?.hops[2].entry.url).toBe("https://auth.example/done");
    expect(chain?.broken).toBe(false);
    expect(
      chain?.deltas[0].headerDiff.requestCookies.some(
        (d) => d.name === "sid" && d.kind === "added",
      ),
    ).toBe(true);
  });

  it("flags POST→GET method change on checkout chain", () => {
    const checkout = analysis.entries.find((e) =>
      e.url.endsWith("/checkout"),
    );
    const chain = findChainForEntry(report, 0, checkout!.indexInFile);
    expect(chain?.hops).toHaveLength(2);
    expect(chain?.deltas[0].methodChanged).toBe(true);
  });

  it("marks legacy redirect as broken", () => {
    const legacy = analysis.entries.find((e) => e.url.endsWith("/legacy"));
    const chain = findChainForEntry(report, 0, legacy!.indexInFile);
    expect(chain?.broken).toBe(true);
    expect(chain?.hops).toHaveLength(1);
  });
});
