import type { EntryRecord, HarAnalysis } from "@/types/har";
import {
  normalizeTiming,
  type TimingPhaseKey,
  TIMING_PHASE_KEYS,
} from "@/utils/perfStats";

// ---------------------------------------------------------------------------
// Constants / types
// ---------------------------------------------------------------------------

/** Default slow threshold (3 seconds). */
export const DEFAULT_SLOW_MS = 3000;

export type BottleneckKind =
  | "ttfb"
  | "receive"
  | "connect"
  | "dns"
  | "ssl"
  | "send"
  | "mixed"
  | "unknown";

export interface SlowEntry {
  fileIndex: number;
  entryIndex: number;
  entry: EntryRecord;
  bottleneck: BottleneckKind;
  /** Share of summed display phases for the dominant phase (0–1). */
  bottleneckShare: number;
  /** Dominant phase key when bottleneck is a concrete phase. */
  dominantPhase: TimingPhaseKey | null;
}

export interface SlowFileReport {
  fileIndex: number;
  fileName: string;
  slowCount: number;
  entries: SlowEntry[];
}

export interface SlowReport {
  minMs: number;
  files: SlowFileReport[];
  slowCount: number;
  /** Counts by bottleneck kind across all slow entries. */
  bottleneckCounts: Record<BottleneckKind, number>;
}

export type FileScope = "all" | number;

// ---------------------------------------------------------------------------
// Bottleneck classification
// ---------------------------------------------------------------------------

const BOTTLENECK_LABELS: Record<BottleneckKind, string> = {
  ttfb: "Server (TTFB)",
  receive: "Transfer (Receive)",
  connect: "Connection",
  dns: "DNS",
  ssl: "SSL",
  send: "Send",
  mixed: "Mixed",
  unknown: "Unknown",
};

const PHASE_TO_BOTTLENECK: Record<TimingPhaseKey, BottleneckKind> = {
  wait: "ttfb",
  receive: "receive",
  connect: "connect",
  dns: "dns",
  ssl: "ssl",
  send: "send",
};

/** Human-readable bottleneck label for chips / tables. */
export function bottleneckLabel(kind: BottleneckKind): string {
  return BOTTLENECK_LABELS[kind];
}

/**
 * Classify which timing phase dominates a request.
 * Uses display phases (blocked excluded). If no phase is ≥50% of the phase
 * sum, returns `mixed`. Empty timings → `unknown`.
 */
export function classifyBottleneck(entry: EntryRecord): {
  bottleneck: BottleneckKind;
  bottleneckShare: number;
  dominantPhase: TimingPhaseKey | null;
} {
  const phases = TIMING_PHASE_KEYS.map((key) => ({
    key,
    ms: normalizeTiming(entry.timings?.[key]),
  }));
  const total = phases.reduce((s, p) => s + p.ms, 0);
  if (total <= 0) {
    return { bottleneck: "unknown", bottleneckShare: 0, dominantPhase: null };
  }

  let best = phases[0];
  for (const p of phases) {
    if (p.ms > best.ms) best = p;
  }
  const share = best.ms / total;
  if (share < 0.5) {
    return { bottleneck: "mixed", bottleneckShare: share, dominantPhase: best.key };
  }
  return {
    bottleneck: PHASE_TO_BOTTLENECK[best.key],
    bottleneckShare: share,
    dominantPhase: best.key,
  };
}

export function isSlowEntry(entry: EntryRecord, minMs: number): boolean {
  return Number.isFinite(entry.time) && entry.time > minMs;
}

// ---------------------------------------------------------------------------
// Store analysis
// ---------------------------------------------------------------------------

function emptyBottleneckCounts(): Record<BottleneckKind, number> {
  return {
    ttfb: 0,
    receive: 0,
    connect: 0,
    dns: 0,
    ssl: 0,
    send: 0,
    mixed: 0,
    unknown: 0,
  };
}

export function analyzeSlowStore(
  analyses: HarAnalysis[],
  minMs: number = DEFAULT_SLOW_MS,
): SlowReport {
  const threshold = Number.isFinite(minMs) && minMs >= 0 ? minMs : DEFAULT_SLOW_MS;
  const bottleneckCounts = emptyBottleneckCounts();
  const files: SlowFileReport[] = [];
  let slowCount = 0;

  analyses.forEach((a, fileIndex) => {
    const entries: SlowEntry[] = [];
    a.entries.forEach((entry, entryIndex) => {
      if (!isSlowEntry(entry, threshold)) return;
      const cls = classifyBottleneck(entry);
      const row: SlowEntry = {
        fileIndex,
        entryIndex,
        entry,
        bottleneck: cls.bottleneck,
        bottleneckShare: cls.bottleneckShare,
        dominantPhase: cls.dominantPhase,
      };
      entries.push(row);
      bottleneckCounts[cls.bottleneck] += 1;
    });
    entries.sort((x, y) => y.entry.time - x.entry.time);
    files.push({
      fileIndex,
      fileName: a.fileName,
      slowCount: entries.length,
      entries,
    });
    slowCount += entries.length;
  });

  return { minMs: threshold, files, slowCount, bottleneckCounts };
}

/** Flatten slow entries, optionally scoped to one file. */
export function flattenSlowEntries(
  report: SlowReport,
  fileScope: FileScope = "all",
): SlowEntry[] {
  if (fileScope === "all") {
    return report.files
      .flatMap((f) => f.entries)
      .sort((a, b) => b.entry.time - a.entry.time);
  }
  return report.files[fileScope]?.entries.slice() ?? [];
}

/** Filter slow rows by bottleneck kind (`all` = no filter). */
export function filterByBottleneck(
  rows: SlowEntry[],
  kind: BottleneckKind | "all",
): SlowEntry[] {
  if (kind === "all") return rows;
  return rows.filter((r) => r.bottleneck === kind);
}

/** Cheap count for home badge / tools without building full row details. */
export function countSlowEntries(
  analyses: HarAnalysis[],
  minMs: number = DEFAULT_SLOW_MS,
): number {
  const threshold = Number.isFinite(minMs) && minMs >= 0 ? minMs : DEFAULT_SLOW_MS;
  let n = 0;
  for (const a of analyses) {
    for (const e of a.entries) {
      if (isSlowEntry(e, threshold)) n += 1;
    }
  }
  return n;
}
