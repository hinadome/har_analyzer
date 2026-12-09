"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import StatusBadge from "@/components/StatusBadge";
import { TIMING_PHASES } from "@/components/timingPhases";
import { formatTime } from "@/utils/harParser";
import { hostOf } from "@/utils/hostname";
import { bottleneckLabel } from "@/utils/slowRequests";
import type { WaterfallModel, WaterfallRow } from "@/utils/waterfall";
import type { HarAnalysis } from "@/types/har";

export interface WaterfallQuery {
  file: number;
  minMs: number;
  url: string;
  limit: number;
}

export function PageTitle({ model }: { model: WaterfallModel }) {
  return (
    <div>
      <h2 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
        Request waterfall
      </h2>
      <p className="text-slate-600 dark:text-slate-500 text-sm mt-1">
        Wall-clock timeline for{" "}
        <span className="font-mono text-slate-700 dark:text-slate-300">
          {model.fileName}
        </span>
        {" — "}
        {model.rows.length.toLocaleString()} of{" "}
        {model.totalEntries.toLocaleString()} requests shown
        {model.filteredOut > 0
          ? ` (${model.filteredOut.toLocaleString()} filtered or capped)`
          : ""}
        . Bars start at each request&rsquo;s{" "}
        <span className="font-mono text-xs">startedDateTime</span>; segments use
        DNS → Receive phases.
      </p>
    </div>
  );
}

export function FilterBar({
  analyses,
  query,
  setQuery,
}: {
  analyses: HarAnalysis[];
  query: WaterfallQuery;
  setQuery: (patch: Partial<WaterfallQuery>) => void;
}) {
  const [minInput, setMinInput] = useState(String(query.minMs || ""));
  const [urlInput, setUrlInput] = useState(query.url);

  useEffect(() => {
    setMinInput(query.minMs > 0 ? String(query.minMs) : "");
  }, [query.minMs]);
  useEffect(() => {
    setUrlInput(query.url);
  }, [query.url]);

  useEffect(() => {
    if (urlInput === query.url) return;
    const t = setTimeout(() => setQuery({ url: urlInput }), 200);
    return () => clearTimeout(t);
  }, [urlInput, query.url, setQuery]);

  const commitMin = () => {
    if (minInput.trim() === "") {
      setQuery({ minMs: 0 });
      return;
    }
    const n = Number(minInput);
    if (!Number.isFinite(n) || n < 0) {
      setMinInput(query.minMs > 0 ? String(query.minMs) : "");
      return;
    }
    setQuery({ minMs: Math.round(n) });
  };

  const labelClass =
    "block text-xs uppercase tracking-wider text-slate-600 dark:text-slate-500 mb-1.5";
  const controlClass =
    "h-9 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-3 text-sm text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-500";

  return (
    <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-4 flex flex-wrap items-end gap-4">
      <div>
        <label htmlFor="wf-file" className={labelClass}>
          File
        </label>
        <select
          id="wf-file"
          value={query.file}
          onChange={(e) => setQuery({ file: Number(e.target.value) })}
          className={`max-w-[260px] ${controlClass}`}
        >
          {analyses.map((a, i) => (
            <option key={i} value={i}>
              {a.fileName}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="wf-min" className={labelClass}>
          Min time (ms)
        </label>
        <div className="flex items-center gap-2">
          <input
            id="wf-min"
            type="number"
            min={0}
            step={100}
            placeholder="0 = all"
            value={minInput}
            onChange={(e) => setMinInput(e.target.value)}
            onBlur={commitMin}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitMin();
            }}
            className={`w-32 font-mono ${controlClass}`}
          />
          <button
            type="button"
            onClick={() => setQuery({ minMs: 3000 })}
            className="text-sm text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
          >
            Slow only (&gt;3s)
          </button>
        </div>
      </div>
      <div className="min-w-[200px] flex-1">
        <label htmlFor="wf-url" className={labelClass}>
          URL contains
        </label>
        <input
          id="wf-url"
          type="text"
          value={urlInput}
          onChange={(e) => setUrlInput(e.target.value)}
          placeholder="/api, cdn…"
          className={`w-full font-mono ${controlClass}`}
        />
      </div>
      <div>
        <label htmlFor="wf-limit" className={labelClass}>
          Row limit
        </label>
        <select
          id="wf-limit"
          value={query.limit}
          onChange={(e) => setQuery({ limit: Number(e.target.value) })}
          className={controlClass}
        >
          {[50, 100, 200, 500].map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </div>
      {query.minMs > 0 && (
        <Link
          href={`/slow?file=${query.file}&minTime=${query.minMs}`}
          className="text-sm font-medium text-blue-600 dark:text-blue-400 hover:underline min-h-9 inline-flex items-center"
        >
          Slow list →
        </Link>
      )}
    </div>
  );
}

export function PhaseLegend() {
  return (
    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
      {TIMING_PHASES.map((p) => (
        <span key={p.key} className="inline-flex items-center gap-1.5">
          <span className={`w-2.5 h-2.5 rounded-sm ${p.dot}`} />
          {p.label}
        </span>
      ))}
    </div>
  );
}

export function WaterfallChart({
  model,
  showHost = true,
}: {
  model: WaterfallModel;
  /** When false (global domain filter active), omit the host subline. */
  showHost?: boolean;
}) {
  const ticks = useMemo(() => buildTicks(model.spanMs), [model.spanMs]);

  if (model.rows.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40 px-6 py-10 text-center text-sm text-slate-600 dark:text-slate-400">
        No requests match the current filters
        {model.originIso === null && model.totalEntries > 0
          ? " (entries need valid startedDateTime values)."
          : "."}
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
      <div className="overflow-x-auto">
        <div className="min-w-[720px]">
          {/* Axis */}
          <div className="grid grid-cols-[minmax(220px,32%)_1fr] border-b border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900/60">
            <div className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
              Request
            </div>
            <div className="relative h-8 border-l border-slate-200 dark:border-slate-700">
              {ticks.map((t) => (
                <div
                  key={t.ms}
                  className="absolute top-0 bottom-0 border-l border-slate-200/80 dark:border-slate-700/80"
                  style={{ left: `${(t.ms / model.spanMs) * 100}%` }}
                >
                  <span className="absolute top-1 left-1 text-[10px] font-mono text-slate-500 whitespace-nowrap">
                    {formatTime(t.ms)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {model.rows.map((row) => (
            <WaterfallRowView
              key={`${row.entryIndex}-${row.startOffsetMs}`}
              row={row}
              fileIndex={model.fileIndex}
              spanMs={model.spanMs}
              showHost={showHost}
            />
          ))}
        </div>
      </div>
      {model.originIso && (
        <div className="px-3 py-2 border-t border-slate-200 dark:border-slate-700 text-[11px] text-slate-500 font-mono">
          Origin {model.originIso} · span {formatTime(model.spanMs)}
        </div>
      )}
    </div>
  );
}

function WaterfallRowView({
  row,
  fileIndex,
  spanMs,
  showHost,
}: {
  row: WaterfallRow;
  fileIndex: number;
  spanMs: number;
  showHost: boolean;
}) {
  const leftPct = (row.startOffsetMs / spanMs) * 100;
  const widthPct = Math.max(0.15, (row.durationMs / spanMs) * 100);
  const phaseTotal = row.phases.reduce((s, p) => s + p.durationMs, 0) || 1;
  const host = hostOf(row.entry.url);
  let pathName = row.entry.url;
  try {
    pathName = new URL(row.entry.url).pathname || "/";
  } catch {
    /* keep */
  }

  return (
    <div className="grid grid-cols-[minmax(220px,32%)_1fr] border-t border-slate-200 dark:border-slate-800 hover:bg-slate-50/80 dark:hover:bg-slate-800/30">
      <div className="px-3 py-2 min-w-0">
        <div className="flex items-center gap-2">
          <span className="font-mono text-[11px] text-slate-500 shrink-0">
            {row.entry.method}
          </span>
          <StatusBadge code={row.entry.status} />
          <span className="text-[10px] text-slate-500 truncate">
            {bottleneckLabel(row.bottleneck)}
          </span>
        </div>
        <Link
          href={`/entry/${fileIndex}/${row.entryIndex}`}
          className="mt-0.5 block font-mono text-xs text-blue-600 dark:text-blue-400 hover:underline truncate"
          title={row.entry.url}
        >
          {pathName}
        </Link>
        {showHost && (
          <p className="mt-0.5 text-[11px] font-mono text-slate-500 dark:text-slate-500 truncate">
            {host}
          </p>
        )}
        <p className="text-[10px] font-mono text-slate-500 mt-0.5">
          {formatTime(row.durationMs)} · +{formatTime(row.startOffsetMs)}
        </p>
      </div>
      <div
        className={`relative border-l border-slate-200 dark:border-slate-700 px-0 ${
          showHost ? "h-[68px]" : "h-[52px]"
        }`}
      >
        <div
          className={`absolute h-5 rounded-sm overflow-hidden flex shadow-sm ${
            showHost ? "top-5" : "top-3"
          }`}
          style={{
            left: `${leftPct}%`,
            width: `${widthPct}%`,
            minWidth: 2,
          }}
          title={`${formatTime(row.durationMs)} starting +${formatTime(row.startOffsetMs)}`}
        >
          {row.phases.length === 0 ? (
            <div className="h-full w-full bg-slate-400/70" />
          ) : (
            row.phases.map((seg) => {
              const style = TIMING_PHASES.find((p) => p.key === seg.key);
              const w = (seg.durationMs / phaseTotal) * 100;
              return (
                <div
                  key={`${seg.key}-${seg.offsetMs}`}
                  className={`h-full ${style?.bar ?? "bg-slate-400"}`}
                  style={{ width: `${w}%` }}
                  title={`${style?.label ?? seg.key}: ${formatTime(seg.durationMs)}`}
                />
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

function buildTicks(spanMs: number): { ms: number }[] {
  if (spanMs <= 1) return [{ ms: 0 }];
  const nice = [100, 250, 500, 1000, 2000, 5000, 10000, 30000, 60000, 120000];
  let step = nice[0];
  for (const n of nice) {
    if (spanMs / n <= 8) {
      step = n;
      break;
    }
    step = n;
  }
  const ticks: { ms: number }[] = [];
  for (let ms = 0; ms <= spanMs; ms += step) {
    ticks.push({ ms });
  }
  if (ticks[ticks.length - 1]?.ms !== Math.floor(spanMs)) {
    // keep last tick at nice steps only; end label via footer
  }
  return ticks;
}
