"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import StatusBadge from "@/components/StatusBadge";
import { fileColor } from "@/components/shared/fileColors";
import { formatTime } from "@/utils/harParser";
import { hostOf } from "@/utils/hostname";
import {
  bottleneckLabel,
  type BottleneckKind,
  type SlowEntry,
  type SlowReport,
  DEFAULT_SLOW_MS,
} from "@/utils/slowRequests";
import type { HarAnalysis } from "@/types/har";
import type { FileScope, SlowQuery } from "./types";

const BOTTLENECK_OPTIONS: Array<BottleneckKind | "all"> = [
  "all",
  "ttfb",
  "receive",
  "connect",
  "dns",
  "ssl",
  "send",
  "mixed",
  "unknown",
];

export function slowEntryId(row: SlowEntry): string {
  return `${row.fileIndex}:${row.entryIndex}`;
}

export function PageTitle({
  minMs,
  slowCount,
}: {
  minMs: number;
  slowCount: number;
}) {
  return (
    <div>
      <h2 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
        Slow responses
      </h2>
      <p className="text-slate-600 dark:text-slate-500 text-sm mt-1">
        Requests slower than{" "}
        <span className="font-mono text-slate-700 dark:text-slate-300">
          {formatTime(minMs)}
        </span>
        {" "}
        ({slowCount.toLocaleString()} found). Bottleneck chips show which timing
        phase dominates so you can tell server vs transfer vs connection cost.
      </p>
    </div>
  );
}

export function FilterBar({
  analyses,
  query,
  setQuery,
  report,
}: {
  analyses: HarAnalysis[];
  query: SlowQuery;
  setQuery: (patch: Partial<SlowQuery>) => void;
  report: SlowReport;
}) {
  const [minInput, setMinInput] = useState(String(query.minMs));
  useEffect(() => {
    setMinInput(String(query.minMs));
  }, [query.minMs]);

  const commitMin = () => {
    const n = Number(minInput);
    if (!Number.isFinite(n) || n < 0) {
      setMinInput(String(query.minMs));
      return;
    }
    setQuery({ minMs: Math.round(n) });
  };

  return (
    <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-4 flex flex-wrap items-end gap-4">
      <div>
        <label
          htmlFor="slow-min"
          className="block text-xs uppercase tracking-wider text-slate-600 dark:text-slate-500 mb-1.5"
        >
          Min time (ms)
        </label>
        <input
          id="slow-min"
          type="number"
          min={0}
          step={100}
          value={minInput}
          onChange={(e) => setMinInput(e.target.value)}
          onBlur={commitMin}
          onKeyDown={(e) => {
            if (e.key === "Enter") commitMin();
          }}
          className="w-32 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:border-blue-500"
        />
      </div>
      <button
        type="button"
        onClick={() => setQuery({ minMs: DEFAULT_SLOW_MS })}
        className="text-xs text-blue-600 dark:text-blue-400 hover:underline pb-2.5"
      >
        Reset to 3s
      </button>
      {analyses.length > 1 && (
        <div>
          <label
            htmlFor="slow-file"
            className="block text-xs uppercase tracking-wider text-slate-600 dark:text-slate-500 mb-1.5"
          >
            File
          </label>
          <select
            id="slow-file"
            value={query.file === "all" ? "all" : String(query.file)}
            onChange={(e) => {
              const v = e.target.value;
              setQuery({ file: v === "all" ? "all" : Number(v) });
            }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-2 text-xs text-slate-700 dark:text-slate-300 focus:outline-none focus:border-blue-500 max-w-[240px]"
          >
            <option value="all">All files ({analyses.length})</option>
            {analyses.map((a, i) => (
              <option key={i} value={i}>
                {a.fileName} ({report.files[i]?.slowCount ?? 0})
              </option>
            ))}
          </select>
        </div>
      )}
      <div>
        <label
          htmlFor="slow-bn"
          className="block text-xs uppercase tracking-wider text-slate-600 dark:text-slate-500 mb-1.5"
        >
          Bottleneck
        </label>
        <select
          id="slow-bn"
          value={query.bottleneck}
          onChange={(e) =>
            setQuery({
              bottleneck: e.target.value as BottleneckKind | "all",
            })
          }
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-2 text-xs text-slate-700 dark:text-slate-300 focus:outline-none focus:border-blue-500"
        >
          {BOTTLENECK_OPTIONS.map((k) => (
            <option key={k} value={k}>
              {k === "all" ? "All" : bottleneckLabel(k)}
              {k !== "all" ? ` (${report.bottleneckCounts[k]})` : ""}
            </option>
          ))}
        </select>
      </div>
      <div className="ml-auto flex flex-wrap gap-2 pb-1">
        <Link
          href={`/content-search?minTime=${query.minMs}${
            query.file === "all" ? "" : `&file=${query.file}`
          }`}
          className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
        >
          Search bodies of slow →
        </Link>
        {query.file !== "all" && (
          <Link
            href={`/waterfall?file=${query.file}&minTime=${query.minMs}`}
            className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
          >
            Waterfall →
          </Link>
        )}
      </div>
    </div>
  );
}

export function KpiSummary({
  report,
  visibleCount,
}: {
  report: SlowReport;
  visibleCount: number;
}) {
  const topKinds = (
    Object.entries(report.bottleneckCounts) as [BottleneckKind, number][]
  )
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);

  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      <Kpi label="Slow requests" value={report.slowCount.toLocaleString()} />
      <Kpi label="Showing" value={visibleCount.toLocaleString()} />
      <Kpi label="Threshold" value={formatTime(report.minMs)} />
      <Kpi
        label="Top bottleneck"
        value={topKinds[0] ? bottleneckLabel(topKinds[0][0]) : "—"}
        sub={
          topKinds.length > 0
            ? topKinds
                .map(([k, n]) => `${bottleneckLabel(k)} ${n}`)
                .join(" · ")
            : undefined
        }
      />
    </div>
  );
}

function Kpi({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/40 px-4 py-3">
      <p className="text-xs uppercase tracking-wider text-slate-500">{label}</p>
      <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 truncate">
        {value}
      </p>
      {sub && (
        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-500 truncate">
          {sub}
        </p>
      )}
    </div>
  );
}

export function SlowTable({
  rows,
  analyses,
  query,
  setQuery,
  showHost = true,
}: {
  rows: SlowEntry[];
  analyses: HarAnalysis[];
  query: SlowQuery;
  setQuery: (patch: Partial<SlowQuery>) => void;
  /** When false (global domain filter active), omit the host subline. */
  showHost?: boolean;
}) {
  const pageSize = 50;
  const [page, setPage] = useState(1);
  const expandedRef = useRef<HTMLTableRowElement | null>(null);

  useEffect(() => {
    setPage(1);
  }, [query.file, query.minMs, query.bottleneck, rows.length]);

  useEffect(() => {
    if (!query.expand || rows.length === 0) return;
    const idx = rows.findIndex((r) => slowEntryId(r) === query.expand);
    if (idx >= 0) setPage(Math.floor(idx / pageSize) + 1);
  }, [query.expand, rows]);

  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40 px-6 py-10 text-center text-sm text-slate-600 dark:text-slate-400">
        No requests slower than {formatTime(query.minMs)}.
      </div>
    );
  }

  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginated = rows.slice((safePage - 1) * pageSize, safePage * pageSize);
  const maxTime = rows[0]?.entry.time || 1;

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="bg-slate-100 dark:bg-slate-900/60">
              <th className="py-2.5 px-3 text-left text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider w-6">
                <span className="sr-only">Expand</span>
              </th>
              <th className="py-2.5 px-3 text-left text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                File
              </th>
              <th className="py-2.5 px-3 text-left text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                Method
              </th>
              <th className="py-2.5 px-3 text-left text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                Status
              </th>
              <th className="py-2.5 px-3 text-left text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                URL
              </th>
              <th className="py-2.5 px-3 text-right text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                Time
              </th>
              <th className="py-2.5 px-3 text-left text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                Bottleneck
              </th>
            </tr>
          </thead>
          <tbody>
            {paginated.map((row) => {
              const id = slowEntryId(row);
              const expanded = query.expand === id;
              return (
                <SlowRow
                  key={id}
                  row={row}
                  analyses={analyses}
                  maxTime={maxTime}
                  expanded={expanded}
                  showHost={showHost}
                  onToggle={() => setQuery({ expand: expanded ? "" : id })}
                  rowRef={expanded ? expandedRef : undefined}
                />
              );
            })}
          </tbody>
        </table>
      </div>
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-slate-600 dark:text-slate-400">
          <span>
            Showing {((safePage - 1) * pageSize + 1).toLocaleString()}–
            {Math.min(safePage * pageSize, rows.length).toLocaleString()} of{" "}
            {rows.length.toLocaleString()}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={safePage === 1}
              className="px-3 py-1.5 rounded bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 disabled:opacity-40"
            >
              Previous
            </button>
            <span className="px-3 py-1.5">
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={safePage === totalPages}
              className="px-3 py-1.5 rounded bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function SlowRow({
  row,
  analyses,
  maxTime,
  expanded,
  showHost,
  onToggle,
  rowRef,
}: {
  row: SlowEntry;
  analyses: HarAnalysis[];
  maxTime: number;
  expanded: boolean;
  showHost: boolean;
  onToggle: () => void;
  rowRef?: React.RefObject<HTMLTableRowElement | null>;
}) {
  const { entry } = row;
  const color = fileColor(row.fileIndex);
  const fileName = analyses[row.fileIndex]?.fileName ?? "?";
  const host = hostOf(entry.url);
  let pathName = entry.url;
  try {
    pathName = new URL(entry.url).pathname || "/";
  } catch {
    /* keep url */
  }

  return (
    <Fragment>
      <tr
        ref={rowRef}
        className={`border-t border-slate-200 dark:border-slate-800 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
          expanded ? "bg-slate-50 dark:bg-slate-800/40" : ""
        }`}
        onClick={onToggle}
      >
        <td className="py-2 px-3 align-top">
          <svg
            className={`w-3.5 h-3.5 text-slate-400 transition-transform ${expanded ? "rotate-90" : ""}`}
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M9 5l7 7-7 7"
            />
          </svg>
        </td>
        <td className="py-2 px-3 align-top">
          <span className="inline-flex items-center gap-1.5 text-xs">
            <span className={`w-1.5 h-1.5 rounded-full ${color.dot}`} />
            <span className="truncate max-w-[140px]" title={fileName}>
              {fileName}
            </span>
          </span>
        </td>
        <td className="py-2 px-3 align-top font-mono text-xs">{entry.method}</td>
        <td className="py-2 px-3 align-top">
          <StatusBadge code={entry.status} />
        </td>
        <td className="py-2 px-3 align-top font-mono text-xs max-w-[360px]" title={entry.url}>
          <Link
            href={`/entry/${row.fileIndex}/${row.entryIndex}`}
            onClick={(e) => e.stopPropagation()}
            className="text-blue-600 dark:text-blue-400 hover:underline block truncate"
          >
            {pathName}
          </Link>
          {showHost && (
            <p className="mt-0.5 text-[11px] font-mono text-slate-500 dark:text-slate-500 truncate">
              {host}
            </p>
          )}
          <div className="mt-1 h-1 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
            <div
              className="h-full rounded-full bg-amber-500"
              style={{ width: `${Math.min(100, (entry.time / maxTime) * 100)}%` }}
            />
          </div>
        </td>
        <td className="py-2 px-3 align-top text-right font-mono text-xs text-amber-700 dark:text-amber-400 whitespace-nowrap">
          {formatTime(entry.time)}
        </td>
        <td className="py-2 px-3 align-top">
          <BottleneckChip row={row} />
        </td>
      </tr>
      {expanded && (
        <tr className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40">
          <td colSpan={7} className="px-4 py-3 text-sm space-y-2">
            <p className="font-mono text-xs text-slate-600 dark:text-slate-400 break-all">
              {entry.url}
            </p>
            <div className="flex flex-wrap gap-3 text-xs">
              <Link
                href={`/entry/${row.fileIndex}/${row.entryIndex}`}
                className="text-blue-600 dark:text-blue-400 hover:underline"
              >
                Entry detail →
              </Link>
              <Link
                href={`/compare?url=${encodeURIComponent(entry.url)}`}
                className="text-blue-600 dark:text-blue-400 hover:underline"
              >
                Compare URL →
              </Link>
              <Link
                href={`/waterfall?file=${row.fileIndex}&minTime=${DEFAULT_SLOW_MS}`}
                className="text-blue-600 dark:text-blue-400 hover:underline"
              >
                File waterfall →
              </Link>
              <Link
                href={`/content-search?minTime=${DEFAULT_SLOW_MS}&url=${encodeURIComponent(
                  (() => {
                    try {
                      return new URL(entry.url).pathname;
                    } catch {
                      return entry.url;
                    }
                  })(),
                )}&file=${row.fileIndex}`}
                className="text-blue-600 dark:text-blue-400 hover:underline"
              >
                Search body →
              </Link>
            </div>
          </td>
        </tr>
      )}
    </Fragment>
  );
}

export function BottleneckChip({ row }: { row: SlowEntry }) {
  const pct = Math.round(row.bottleneckShare * 100);
  return (
    <span
      className="inline-flex items-center gap-1 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-1.5 py-0.5 text-[11px] text-slate-700 dark:text-slate-300"
      title={
        row.dominantPhase
          ? `${row.dominantPhase} ${pct}% of phase sum`
          : undefined
      }
    >
      {bottleneckLabel(row.bottleneck)}
      {row.bottleneck !== "unknown" && row.bottleneck !== "mixed" && (
        <span className="font-mono text-slate-500">{pct}%</span>
      )}
    </span>
  );
}

/** Compact table used on the performance overview page. */
export function SlowPreviewTable({
  rows,
  analyses,
  minMs,
  showHost = true,
}: {
  rows: SlowEntry[];
  analyses: HarAnalysis[];
  minMs: number;
  /** When false (global domain filter active), omit the host subline. */
  showHost?: boolean;
}) {
  const preview = useMemo(() => rows.slice(0, 15), [rows]);
  if (rows.length === 0) {
    return (
      <p className="text-sm text-slate-600 dark:text-slate-500 px-4 py-6 text-center">
        No requests slower than {formatTime(minMs)}.
      </p>
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-slate-100 dark:bg-slate-900/40">
          <tr>
            <th className="text-left py-2 px-3 text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
              File
            </th>
            <th className="text-left py-2 px-3 text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
              URL
            </th>
            <th className="text-right py-2 px-3 text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
              Time
            </th>
            <th className="text-left py-2 px-3 text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
              Bottleneck
            </th>
          </tr>
        </thead>
        <tbody>
          {preview.map((row) => {
            const c = fileColor(row.fileIndex);
            const host = hostOf(row.entry.url);
            let pathName = row.entry.url;
            try {
              pathName = new URL(row.entry.url).pathname || "/";
            } catch {
              /* keep url */
            }
            return (
              <tr
                key={slowEntryId(row)}
                className="border-t border-slate-200 dark:border-slate-700/50"
              >
                <td className="py-2 px-3">
                  <span className="inline-flex items-center gap-1.5 text-xs">
                    <span className={`w-1.5 h-1.5 rounded-full ${c.dot}`} />
                    <span className="truncate max-w-[120px]">
                      {analyses[row.fileIndex]?.fileName}
                    </span>
                  </span>
                </td>
                <td className="py-2 px-3 font-mono text-xs max-w-[280px]" title={row.entry.url}>
                  <Link
                    href={`/entry/${row.fileIndex}/${row.entryIndex}`}
                    className="text-blue-600 dark:text-blue-400 hover:underline block truncate"
                  >
                    {pathName}
                  </Link>
                  {showHost && (
                    <p className="mt-0.5 text-[11px] font-mono text-slate-500 dark:text-slate-500 truncate">
                      {host}
                    </p>
                  )}
                </td>
                <td className="py-2 px-3 text-right font-mono text-xs text-amber-700 dark:text-amber-400">
                  {formatTime(row.entry.time)}
                </td>
                <td className="py-2 px-3">
                  <BottleneckChip row={row} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {rows.length > preview.length && (
        <div className="px-3 py-2 border-t border-slate-200 dark:border-slate-700 text-xs text-slate-500">
          Showing {preview.length} of {rows.length}.{" "}
          <Link
            href={`/slow?minTime=${minMs}`}
            className="text-blue-600 dark:text-blue-400 hover:underline"
          >
            View all →
          </Link>
        </div>
      )}
    </div>
  );
}

export type { FileScope };
