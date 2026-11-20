/**
 * Reconstruct HTTP redirect chains from HAR entries.
 *
 * Links a 3xx hop to the next request by resolving Location / redirectURL,
 * then matching the closest unused same-file follow-up within a time window.
 * Hop-to-hop header/cookie deltas reuse computeHeaderDiff.
 */

import type { EntryRecord, HarAnalysis } from "@/types/har";
import { findHeader } from "@/utils/entryStats";
import {
  computeHeaderDiff,
  type HeaderDiffResult,
} from "@/utils/headerDiff";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Max gap (ms) between a redirect response start and the follow-up request. */
export const REDIRECT_PAIR_WINDOW_MS = 10_000;

/** Safety cap against Location cycles / mis-links. */
export const MAX_CHAIN_LENGTH = 20;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface RedirectHop {
  entry: EntryRecord;
  indexInFile: number;
  /** Resolved absolute target from Location / redirectURL; null if none. */
  targetUrl: string | null;
  isRedirect: boolean;
}

export interface HopDelta {
  fromIndex: number;
  toIndex: number;
  urlChanged: boolean;
  methodChanged: boolean;
  headerDiff: HeaderDiffResult;
}

export interface RedirectChain {
  id: string;
  harFileIndex: number;
  harFileName: string;
  hops: RedirectHop[];
  deltas: HopDelta[];
  totalTimeMs: number;
  /** True when the last hop is still a 3xx (follow-up missing from HAR). */
  broken: boolean;
}

export interface RedirectFileReport {
  harFileIndex: number;
  harFileName: string;
  chains: RedirectChain[];
  hopCount: number;
  brokenCount: number;
}

export interface RedirectReport {
  files: RedirectFileReport[];
  chains: RedirectChain[];
  chainCount: number;
  hopCount: number;
  brokenCount: number;
}

// ---------------------------------------------------------------------------
// Status / URL helpers
// ---------------------------------------------------------------------------

/** True for redirect statuses that carry a Location (excludes 304). */
export function isRedirectStatus(status: number): boolean {
  return status >= 300 && status < 400 && status !== 304;
}

/**
 * Normalize a URL for redirect follow matching.
 * Keeps origin + path + search; drops fragment; collapses trailing slash
 * on the path (except "/").
 */
export function redirectUrlKey(url: string): string {
  try {
    const u = new URL(url);
    let path = u.pathname;
    if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
    return `${u.origin}${path}${u.search}`;
  } catch {
    return url;
  }
}

/**
 * Resolve the redirect target for an entry: prefer non-empty redirectURL,
 * else Location header. Relative values resolve against the request URL.
 */
export function resolveRedirectTarget(entry: EntryRecord): string | null {
  const raw =
    (entry.redirectURL && entry.redirectURL.trim()) ||
    findHeader(entry.responseHeaders, "Location") ||
    "";
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    return new URL(trimmed, entry.url).href;
  } catch {
    return trimmed;
  }
}

function entryStartMs(entry: EntryRecord): number {
  const t = Date.parse(entry.startedDateTime);
  return Number.isFinite(t) ? t : 0;
}

function makeHop(entry: EntryRecord, indexInFile: number): RedirectHop {
  const isRedirect = isRedirectStatus(entry.status);
  return {
    entry,
    indexInFile,
    targetUrl: isRedirect ? resolveRedirectTarget(entry) : null,
    isRedirect,
  };
}

function hopDelta(from: RedirectHop, to: RedirectHop): HopDelta {
  return {
    fromIndex: from.indexInFile,
    toIndex: to.indexInFile,
    urlChanged: from.entry.url !== to.entry.url,
    methodChanged:
      from.entry.method.toUpperCase() !== to.entry.method.toUpperCase(),
    headerDiff: computeHeaderDiff(from.entry, to.entry),
  };
}

// ---------------------------------------------------------------------------
// Linking
// ---------------------------------------------------------------------------

/**
 * Find the next entry that follows a redirect hop.
 * Prefers closest unused candidate by start-time delta within the window.
 * Method is not required to match (browsers may change POST→GET on 302/303).
 */
export function findRedirectFollowUp(
  hop: RedirectHop,
  entries: EntryRecord[],
  used: Set<number>,
  windowMs: number = REDIRECT_PAIR_WINDOW_MS,
): number | null {
  if (!hop.isRedirect || !hop.targetUrl) return null;
  const targetKey = redirectUrlKey(hop.targetUrl);
  const hopStart = entryStartMs(hop.entry);

  let bestIdx: number | null = null;
  let bestDelta = Infinity;

  for (let i = 0; i < entries.length; i++) {
    if (used.has(i)) continue;
    if (i === hop.indexInFile) continue;
    const candidate = entries[i];
    if (redirectUrlKey(candidate.url) !== targetKey) continue;

    const delta = entryStartMs(candidate) - hopStart;
    if (delta < 0) continue;
    if (delta > windowMs) continue;
    // Same-millisecond entries: only accept later positions in the HAR.
    if (delta === 0 && i < hop.indexInFile) continue;

    if (
      delta < bestDelta ||
      (delta === bestDelta && (bestIdx === null || i < bestIdx))
    ) {
      bestDelta = delta;
      bestIdx = i;
    }
  }

  return bestIdx;
}

/**
 * Walk forward from a root redirect hop, consuming follow-ups.
 */
export function buildChainFromRoot(
  rootIndex: number,
  entries: EntryRecord[],
  usedAsFollowUp: Set<number>,
  harFileIndex: number,
  harFileName: string,
): RedirectChain | null {
  const root = entries[rootIndex];
  if (!root || !isRedirectStatus(root.status)) return null;

  const hops: RedirectHop[] = [];
  const deltas: HopDelta[] = [];
  let currentIdx = rootIndex;
  const visited = new Set<number>();

  while (hops.length < MAX_CHAIN_LENGTH) {
    if (visited.has(currentIdx)) break;
    visited.add(currentIdx);

    const hop = makeHop(entries[currentIdx], currentIdx);
    hops.push(hop);

    if (!hop.isRedirect) break;

    const nextIdx = findRedirectFollowUp(hop, entries, usedAsFollowUp);
    if (nextIdx === null) break;

    usedAsFollowUp.add(nextIdx);
    const nextHop = makeHop(entries[nextIdx], nextIdx);
    deltas.push(hopDelta(hop, nextHop));
    currentIdx = nextIdx;
  }

  // If the loop exited because we linked a next hop as the last iteration
  // start, the last hop was already pushed when isRedirect was false or
  // when follow-up was null. When we break after linking, we need the final
  // hop on the chain — findRedirectFollowUp path pushes delta then continues
  // which pushes the next hop at loop start. Good.

  // Edge: we linked nextIdx and then hit MAX — ensure last linked hop is present.
  // Actually the while always pushes current before looking for next, so OK.

  const last = hops[hops.length - 1];
  const broken = last.isRedirect;

  return {
    id: `${harFileIndex}:${rootIndex}`,
    harFileIndex,
    harFileName,
    hops,
    deltas,
    totalTimeMs: hops.reduce((s, h) => s + (h.entry.time || 0), 0),
    broken,
  };
}

/**
 * Build all redirect chains for one HAR file's entries.
 * Walk entries in order; each redirect not already consumed as a follow-up
 * starts a new chain.
 */
export function analyzeFileRedirects(
  entries: EntryRecord[],
  harFileIndex: number,
  harFileName: string,
): RedirectFileReport {
  let hopCount = 0;
  for (const e of entries) {
    if (isRedirectStatus(e.status)) hopCount++;
  }

  const usedAsFollowUp = new Set<number>();
  const chains: RedirectChain[] = [];

  for (let i = 0; i < entries.length; i++) {
    if (!isRedirectStatus(entries[i].status)) continue;
    if (usedAsFollowUp.has(i)) continue; // mid-chain hop already claimed
    const chain = buildChainFromRoot(
      i,
      entries,
      usedAsFollowUp,
      harFileIndex,
      harFileName,
    );
    if (chain && chain.hops.length > 0) chains.push(chain);
  }

  return {
    harFileIndex,
    harFileName,
    chains,
    hopCount,
    brokenCount: chains.filter((c) => c.broken).length,
  };
}

export function analyzeStoreRedirects(
  analyses: HarAnalysis[],
): RedirectReport {
  const files = analyses.map((a) =>
    analyzeFileRedirects(a.entries, a.fileIndex, a.fileName),
  );
  const chains = files.flatMap((f) => f.chains);
  return {
    files,
    chains,
    chainCount: chains.length,
    hopCount: files.reduce((s, f) => s + f.hopCount, 0),
    brokenCount: files.reduce((s, f) => s + f.brokenCount, 0),
  };
}

/** Find the chain containing a given entry (any hop), or null. */
export function findChainForEntry(
  report: RedirectReport,
  harFileIndex: number,
  indexInFile: number,
): RedirectChain | null {
  for (const chain of report.chains) {
    if (chain.harFileIndex !== harFileIndex) continue;
    if (chain.hops.some((h) => h.indexInFile === indexInFile)) return chain;
  }
  return null;
}

/** Stable id for deep links / expand state. */
export function redirectChainId(chain: RedirectChain): string {
  return chain.id;
}
