"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import StatusBadge from "@/components/StatusBadge";
import { fileColor } from "@/components/shared/fileColors";
import { formatTime } from "@/utils/harParser";
import {
  redirectChainId,
  type RedirectChain,
  type RedirectFileReport,
  type RedirectReport,
} from "@/utils/redirectAnalysis";
import type { HarAnalysis } from "@/types/har";
import type { FileScope, RedirectsQuery } from "./types";
import { RedirectChainPanel } from "./RedirectChainCard";

function ScopeChip({
  active,
  onClick,
  children,
  title,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  title?: string;
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className={`px-3 py-1 rounded-lg text-xs font-medium border transition-colors ${
        active
          ? "bg-blue-600 text-white border-blue-600"
          : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:border-blue-400"
      }`}
    >
      {children}
    </button>
  );
}

export function PageTitle({
  fileCount,
  report,
  visibleCount,
  scope,
}: {
  fileCount: number;
  report: RedirectReport;
  visibleCount: number;
  scope: FileScope;
}) {
  const inScope = scope === "all" ? "all loaded files" : "1 file";
  return (
    <div>
      <h2 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
        Redirects
      </h2>
      <p className="text-slate-600 dark:text-slate-500 text-sm mt-1">
        Follow 3xx Location chains and hop-to-hop header/cookie changes across{" "}
        {inScope} ({fileCount.toLocaleString()} HAR file
        {fileCount !== 1 ? "s" : ""} loaded · {report.chainCount.toLocaleString()}{" "}
        chain{report.chainCount === 1 ? "" : "s"} ·{" "}
        {report.hopCount.toLocaleString()} redirect hop
        {report.hopCount === 1 ? "" : "s"}
        {report.brokenCount > 0
          ? ` · ${report.brokenCount.toLocaleString()} broken`
          : ""}
        · {visibleCount.toLocaleString()} row{visibleCount === 1 ? "" : "s"} in
        table).
      </p>
    </div>
  );
}

export function ScopeBar({
  analyses,
  report,
  query,
  setQuery,
}: {
  analyses: HarAnalysis[];
  report: RedirectReport;
  query: RedirectsQuery;
  setQuery: (patch: Partial<RedirectsQuery>) => void;
}) {
  return (
    <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs uppercase tracking-wider text-slate-600 dark:text-slate-500 mr-1">
          File:
        </span>
        <ScopeChip
          active={query.file === "all"}
          onClick={() => setQuery({ file: "all" })}
        >
          All files ({analyses.length})
        </ScopeChip>
        {analyses.map((a, i) => {
          const c = fileColor(i);
          const r = report.files[i];
          const n = r?.chains.length ?? 0;
          return (
            <ScopeChip
              key={i}
              active={query.file === i}
              onClick={() => setQuery({ file: i })}
              title={a.fileName}
            >
              <span
                className={`inline-block w-2 h-2 rounded-full mr-1.5 ${c.dot}`}
              />
              <span className="truncate max-w-[140px]">{a.fileName}</span>
              {n > 0 && (
                <span className="ml-1 text-amber-700 dark:text-amber-400">
                  ({n})
                </span>
              )}
            </ScopeChip>
          );
        })}
      </div>
      <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer select-none">
        <input
          type="checkbox"
          checked={query.brokenOnly}
          onChange={(e) => setQuery({ brokenOnly: e.target.checked })}
          className="accent-blue-600 rounded"
        />
        Broken chains only
        <span className="text-xs text-slate-500 dark:text-slate-500">
          (last hop still 3xx — follow-up missing from HAR)
        </span>
      </label>
    </div>
  );
}

export function KpiSummary({ files }: { files: RedirectFileReport[] }) {
  const chains = files.reduce((n, f) => n + f.chains.length, 0);
  const hops = files.reduce((n, f) => n + f.hopCount, 0);
  const broken = files.reduce((n, f) => n + f.brokenCount, 0);
  const maxHops = files.reduce(
    (m, f) =>
      Math.max(m, ...f.chains.map((c) => c.hops.length), 0),
    0,
  );

  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      {[
        { label: "Chains", value: chains.toLocaleString() },
        { label: "Redirect hops", value: hops.toLocaleString() },
        { label: "Broken chains", value: broken.toLocaleString() },
        { label: "Longest chain", value: maxHops.toLocaleString() },
      ].map(({ label, value }) => (
        <div
          key={label}
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/40 px-4 py-3"
        >
          <p className="text-xs uppercase tracking-wider text-slate-500 dark:text-slate-500">
            {label}
          </p>
          <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {value}
          </p>
        </div>
      ))}
    </div>
  );
}

interface TableRow {
  chain: RedirectChain;
}

export function ChainsTable({
  files,
  query,
  setQuery,
}: {
  files: RedirectFileReport[];
  analyses: HarAnalysis[];
  query: RedirectsQuery;
  setQuery: (patch: Partial<RedirectsQuery>) => void;
}) {
  const pageSize = 50;
  const [page, setPage] = useState(1);
  const expandRef = useRef<HTMLTableRowElement | null>(null);

  const rows = useMemo<TableRow[]>(() => {
    const out: TableRow[] = [];
    for (const f of files) {
      for (const chain of f.chains) {
        if (query.brokenOnly && !chain.broken) continue;
        out.push({ chain });
      }
    }
    return out;
  }, [files, query.brokenOnly]);

  useEffect(() => {
    setPage(1);
  }, [query.file, query.brokenOnly, rows.length]);

  useEffect(() => {
    if (!query.expand || rows.length === 0) return;
    const idx = rows.findIndex(
      (r) => redirectChainId(r.chain) === query.expand,
    );
    if (idx >= 0) setPage(Math.floor(idx / pageSize) + 1);
  }, [query.expand, rows]);

  useEffect(() => {
    if (!query.expand) return;
    expandRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [query.expand, page]);

  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-5 py-10 text-center text-sm text-slate-600 dark:text-slate-500">
        {query.brokenOnly
          ? "No broken redirect chains in scope."
          : "No redirect chains found in the loaded HAR files."}
      </div>
    );
  }

  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = rows.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize,
  );

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
          Chains
          <span className="ml-2 text-xs font-normal text-slate-600 dark:text-slate-500">
            ({rows.length.toLocaleString()})
          </span>
        </h3>
        {totalPages > 1 && (
          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40"
            >
              Prev
            </button>
            <span>
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead className="bg-slate-100 dark:bg-slate-900/70 text-slate-600 dark:text-slate-400 text-xs uppercase tracking-wider">
            <tr>
              <th className="text-left px-3 py-2 font-semibold w-8" />
              {files.length > 1 || query.file === "all" ? (
                <th className="text-left px-3 py-2 font-semibold w-32">File</th>
              ) : null}
              <th className="text-left px-3 py-2 font-semibold">Start URL</th>
              <th className="text-left px-3 py-2 font-semibold">Final URL</th>
              <th className="text-left px-3 py-2 font-semibold w-28">Statuses</th>
              <th className="text-right px-3 py-2 font-semibold w-16">Hops</th>
              <th className="text-right px-3 py-2 font-semibold w-20">Time</th>
              <th className="text-left px-3 py-2 font-semibold w-24">State</th>
            </tr>
          </thead>
          <tbody>
            {pageRows.map(({ chain }) => {
              const id = redirectChainId(chain);
              const expanded = query.expand === id;
              const start = chain.hops[0];
              const end = chain.hops[chain.hops.length - 1];
              const showFile = files.length > 1 || query.file === "all";
              const color = fileColor(chain.harFileIndex);

              return (
                <ChainRow
                  key={id}
                  chain={chain}
                  start={start}
                  end={end}
                  showFile={showFile}
                  color={color}
                  expanded={expanded}
                  rowRef={expanded ? expandRef : undefined}
                  onToggle={() =>
                    setQuery({ expand: expanded ? "" : id })
                  }
                />
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ChainRow({
  chain,
  start,
  end,
  showFile,
  color,
  expanded,
  rowRef,
  onToggle,
}: {
  chain: RedirectChain;
  start: RedirectChain["hops"][0];
  end: RedirectChain["hops"][0];
  showFile: boolean;
  color: { dot: string };
  expanded: boolean;
  rowRef?: React.RefObject<HTMLTableRowElement | null>;
  onToggle: () => void;
}) {
  const colSpan = showFile ? 8 : 7;
  const statuses = chain.hops.map((h) => h.entry.status);

  return (
    <>
      <tr
        ref={rowRef}
        onClick={onToggle}
        className={`border-t border-slate-200 dark:border-slate-800 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
          expanded ? "bg-slate-50 dark:bg-slate-800/40" : ""
        }`}
      >
        <td className="px-3 py-2 text-slate-400 dark:text-slate-600">
          <span
            className={`inline-block transition-transform ${expanded ? "rotate-90" : ""}`}
          >
            ▸
          </span>
        </td>
        {showFile && (
          <td className="px-3 py-2">
            <span className="inline-flex items-center gap-1.5 text-xs">
              <span className={`w-2 h-2 rounded-full ${color.dot}`} />
              <span className="font-mono truncate max-w-[120px]" title={chain.harFileName}>
                {chain.harFileName}
              </span>
            </span>
          </td>
        )}
        <td className="px-3 py-2 font-mono text-xs break-all max-w-[280px]">
          <Link
            href={`/entry/${chain.harFileIndex}/${start.indexInFile}`}
            className="text-blue-600 dark:text-blue-400 hover:underline"
            onClick={(e) => e.stopPropagation()}
          >
            {truncate(start.entry.url)}
          </Link>
        </td>
        <td className="px-3 py-2 font-mono text-xs break-all max-w-[280px]">
          <Link
            href={`/entry/${chain.harFileIndex}/${end.indexInFile}`}
            className="text-blue-600 dark:text-blue-400 hover:underline"
            onClick={(e) => e.stopPropagation()}
          >
            {truncate(end.entry.url)}
          </Link>
        </td>
        <td className="px-3 py-2">
          <div className="flex flex-wrap gap-1">
            {statuses.map((code, i) => (
              <StatusBadge key={`${code}-${i}`} code={code} />
            ))}
          </div>
        </td>
        <td className="px-3 py-2 text-right font-mono text-xs tabular-nums">
          {chain.hops.length}
        </td>
        <td className="px-3 py-2 text-right font-mono text-xs tabular-nums">
          {formatTime(chain.totalTimeMs)}
        </td>
        <td className="px-3 py-2">
          {chain.broken ? (
            <span className="inline-flex px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
              Broken
            </span>
          ) : (
            <span className="inline-flex px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
              Complete
            </span>
          )}
        </td>
      </tr>
      {expanded && (
        <tr className="border-t border-slate-200 dark:border-slate-800">
          <td colSpan={colSpan} className="p-0">
            <div className="p-3 bg-slate-50/80 dark:bg-slate-950/40">
              <RedirectChainPanel chain={chain} />
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

function truncate(url: string, max = 72): string {
  return url.length > max ? url.slice(0, max) + "…" : url;
}
