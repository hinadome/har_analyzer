/**
 * Shared hostname extraction for grouping URL lists by host
 * (All URLs detail page and the pair-diff unique-URL lists)
 * and for the global domain filter.
 */

import type { EntryRecord, HarAnalysis } from "@/types/har";
import { getContentSizeBucket } from "@/utils/harParser";

/** Extract a display hostname from a URL; falls back for unparseable values. */
export function hostOf(url: string): string {
  try {
    return new URL(url).host || "(no host)";
  } catch {
    return "(invalid URL)";
  }
}

/** True when the entry's request URL host matches `host` (exact, via hostOf). */
export function entryMatchesHost(entry: EntryRecord, host: string): boolean {
  if (!host) return true;
  return hostOf(entry.url) === host;
}

export interface HostCount {
  host: string;
  count: number;
}

/**
 * Union of hosts across analyses, sorted A–Z, with entry counts.
 * Includes fallback buckets like `(invalid URL)` when present.
 */
export function listHosts(analyses: HarAnalysis[]): HostCount[] {
  const map = new Map<string, number>();
  for (const a of analyses) {
    for (const e of a.entries) {
      const h = hostOf(e.url);
      map.set(h, (map.get(h) ?? 0) + 1);
    }
  }
  return Array.from(map.entries())
    .map(([host, count]) => ({ host, count }))
    .sort((a, b) => a.host.localeCompare(b.host));
}

/** Recompute rollup maps from a filtered entry list (keeps file identity). */
export function recomputeAnalysisAggregates(
  analysis: HarAnalysis,
  entries: EntryRecord[],
): HarAnalysis {
  const statusCodeCounts: Record<number, number> = {};
  const methodCounts: Record<string, number> = {};
  const contentTypeCounts: Record<string, number> = {};
  const contentSizeBucketCounts: Record<string, number> = {};
  const serverIPCounts: Record<string, number> = {};
  const uniqueUrls = new Set<string>();
  let totalContentSize = 0;

  for (const e of entries) {
    statusCodeCounts[e.status] = (statusCodeCounts[e.status] || 0) + 1;
    const methodKey = (e.method || "").toUpperCase() || "(no method)";
    methodCounts[methodKey] = (methodCounts[methodKey] || 0) + 1;
    contentTypeCounts[e.contentType] =
      (contentTypeCounts[e.contentType] || 0) + 1;
    const bucket = getContentSizeBucket(e.contentSize);
    contentSizeBucketCounts[bucket] =
      (contentSizeBucketCounts[bucket] || 0) + 1;
    const ipKey = e.serverIPAddress || "(no IP)";
    serverIPCounts[ipKey] = (serverIPCounts[ipKey] || 0) + 1;
    uniqueUrls.add(e.url);
    totalContentSize += e.contentSize;
  }

  return {
    ...analysis,
    entries,
    totalRequests: entries.length,
    totalContentSize,
    statusCodeCounts,
    methodCounts,
    contentTypeCounts,
    contentSizeBucketCounts,
    serverIPCounts,
    uniqueUrlCount: uniqueUrls.size,
  };
}

/**
 * Filter each analysis's entries by request URL host.
 * **Keeps every file** (stable `fileIndex`) even when a file has zero matches —
 * aggregates are recomputed from the remaining entries.
 * Empty `host` returns analyses unchanged.
 */
export function filterAnalysesByHost(
  analyses: HarAnalysis[],
  host: string,
): HarAnalysis[] {
  if (!host) return analyses;
  return analyses.map((a) => {
    const entries = a.entries.filter((e) => entryMatchesHost(e, host));
    if (entries.length === a.entries.length) return a;
    return recomputeAnalysisAggregates(a, entries);
  });
}

/**
 * Group items by the hostname of a URL accessor, preserving the input order
 * of items **within** each host group. Host groups are returned sorted
 * alphabetically by host.
 */
export function groupByHostname<T>(
  items: T[],
  urlOf: (item: T) => string,
): Array<{ host: string; items: T[] }> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const host = hostOf(urlOf(item));
    const list = map.get(host);
    if (list) list.push(item);
    else map.set(host, [item]);
  }
  return Array.from(map.entries())
    .map(([host, groupItems]) => ({ host, items: groupItems }))
    .sort((a, b) => a.host.localeCompare(b.host));
}
