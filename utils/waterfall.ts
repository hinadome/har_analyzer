import type { EntryRecord, HarAnalysis } from "@/types/har";
import {
  normalizeTiming,
  TIMING_PHASE_KEYS,
  type TimingPhaseKey,
} from "@/utils/perfStats";
import { classifyBottleneck, type BottleneckKind } from "@/utils/slowRequests";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface WaterfallPhaseSegment {
  key: TimingPhaseKey;
  /** Offset from request start (ms). */
  offsetMs: number;
  /** Duration (ms). */
  durationMs: number;
}

export interface WaterfallRow {
  entryIndex: number;
  entry: EntryRecord;
  /** ms from timeline origin (min startedDateTime). */
  startOffsetMs: number;
  /** entry.time (ms). */
  durationMs: number;
  phases: WaterfallPhaseSegment[];
  bottleneck: BottleneckKind;
}

export interface WaterfallModel {
  fileIndex: number;
  fileName: string;
  /** Absolute timeline origin (ISO), or null when no valid timestamps. */
  originIso: string | null;
  /** Total wall span of the chart (ms). At least 1. */
  spanMs: number;
  rows: WaterfallRow[];
  /** Rows omitted by filters (for summary copy). */
  filteredOut: number;
  totalEntries: number;
}

export interface WaterfallOptions {
  /** Only include entries with time > minMs. 0 = no time filter. */
  minMs?: number;
  /** Max rows to render (default 200). */
  limit?: number;
  /** Optional case-insensitive URL substring filter. */
  urlContains?: string;
}

export const DEFAULT_WATERFALL_LIMIT = 200;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export function parseStartMs(iso: string): number | null {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
}

function phaseSegments(entry: EntryRecord): WaterfallPhaseSegment[] {
  let cursor = 0;
  const out: WaterfallPhaseSegment[] = [];
  for (const key of TIMING_PHASE_KEYS) {
    const durationMs = normalizeTiming(entry.timings?.[key]);
    if (durationMs > 0) {
      out.push({ key, offsetMs: cursor, durationMs });
    }
    cursor += durationMs;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Build
// ---------------------------------------------------------------------------

/**
 * Build a single-file request waterfall ordered by startedDateTime.
 * Bars are positioned on a shared wall-clock axis from the earliest start.
 */
export function buildWaterfall(
  analysis: HarAnalysis,
  fileIndex: number,
  options: WaterfallOptions = {},
): WaterfallModel {
  const minMs = options.minMs ?? 0;
  const limit = options.limit ?? DEFAULT_WATERFALL_LIMIT;
  const urlNeedle = (options.urlContains ?? "").trim().toLowerCase();
  const totalEntries = analysis.entries.length;

  type Cand = {
    entryIndex: number;
    entry: EntryRecord;
    startAbs: number;
  };

  const candidates: Cand[] = [];
  let filteredOut = 0;

  analysis.entries.forEach((entry, entryIndex) => {
    if (minMs > 0 && !(Number.isFinite(entry.time) && entry.time > minMs)) {
      filteredOut += 1;
      return;
    }
    if (urlNeedle && !entry.url.toLowerCase().includes(urlNeedle)) {
      filteredOut += 1;
      return;
    }
    const startAbs = parseStartMs(entry.startedDateTime);
    if (startAbs === null) {
      filteredOut += 1;
      return;
    }
    candidates.push({ entryIndex, entry, startAbs });
  });

  candidates.sort((a, b) => {
    if (a.startAbs !== b.startAbs) return a.startAbs - b.startAbs;
    return a.entryIndex - b.entryIndex;
  });

  const limited = candidates.slice(0, Math.max(0, limit));
  if (candidates.length > limited.length) {
    filteredOut += candidates.length - limited.length;
  }

  if (limited.length === 0) {
    return {
      fileIndex,
      fileName: analysis.fileName,
      originIso: null,
      spanMs: 1,
      rows: [],
      filteredOut,
      totalEntries,
    };
  }

  const originAbs = limited[0].startAbs;
  let maxEnd = 0;
  const rows: WaterfallRow[] = limited.map(({ entryIndex, entry, startAbs }) => {
    const startOffsetMs = Math.max(0, startAbs - originAbs);
    const durationMs = Number.isFinite(entry.time) && entry.time > 0 ? entry.time : 0;
    maxEnd = Math.max(maxEnd, startOffsetMs + durationMs);
    const cls = classifyBottleneck(entry);
    return {
      entryIndex,
      entry,
      startOffsetMs,
      durationMs,
      phases: phaseSegments(entry),
      bottleneck: cls.bottleneck,
    };
  });

  return {
    fileIndex,
    fileName: analysis.fileName,
    originIso: new Date(originAbs).toISOString(),
    spanMs: Math.max(1, maxEnd),
    rows,
    filteredOut,
    totalEntries,
  };
}
