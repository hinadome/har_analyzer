"use client";

import { useState, useMemo, Suspense } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { HarAnalysis, EntryRecord } from "@/types/har";
import { useScopedAnalyses } from "@/hooks/useScopedAnalyses";
import { formatBytes, formatTime } from "@/utils/harParser";
import { computePerfStats, computeTimingAvgs } from "@/utils/perfStats";
import { isCrossOrigin } from "@/utils/corsAnalysis";
import {
  countSlowEntries,
  DEFAULT_SLOW_MS,
  isSlowEntry,
} from "@/utils/slowRequests";
import StatusBadge from "@/components/StatusBadge";
import { statusColorClass } from "@/components/StatusBadge";
import { TIMING_PHASES } from "@/components/timingPhases";
import { PageShell } from "@/components/shell/PageShell";
import { EmptyState } from "@/components/shell/EmptyState";
import { LoadingState } from "@/components/shell/LoadingState";

type SortField =
  | "startedDateTime"
  | "url"
  | "status"
  | "contentType"
  | "contentSize"
  | "time";

function SortIcon({ active, dir }: { active: boolean; dir: "asc" | "desc" }) {
  return (
    <span
      className={`ml-1 ${active ? "text-blue-600 dark:text-blue-400" : "text-slate-600 dark:text-slate-500 dark:text-slate-600"}`}
    >
      {dir === "asc" ? "↑" : "↓"}
    </span>
  );
}

export default function FileDetailPage() {
  return (
    <Suspense fallback={<LoadingState fullScreen message="Loading…" />}>
      <FileDetailPageContent />
    </Suspense>
  );
}

function FileDetailPageContent() {
  const params = useParams<{ index: string }>();
  const fileIndex = parseInt(params.index ?? "0", 10);
  const searchParams = useSearchParams();
  const initialSearch = searchParams.get("search") ?? "";
  const initialSlowOnly =
    searchParams.get("slow") === "1" || searchParams.get("minTime") === "3000";

  const { analyses, unfilteredAnalyses, isLoading, domain, domainFilterActive } =
    useScopedAnalyses();
  const analysis = analyses[fileIndex] ?? null;
  const notFound = !isLoading && !unfilteredAnalyses[fileIndex];

  const [sortField, setSortField] = useState<SortField>("url");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [search, setSearch] = useState(initialSearch);
  const [slowOnly, setSlowOnly] = useState(initialSlowOnly);
  const [page, setPage] = useState(1);
  const pageSize = 50;

  const slowCount = useMemo(
    () => (analysis ? countSlowEntries([analysis], DEFAULT_SLOW_MS) : 0),
    [analysis],
  );

  const filtered = useMemo<EntryRecord[]>(() => {
    if (!analysis) return [];
    let rows = analysis.entries;
    if (slowOnly) {
      rows = rows.filter((e) => isSlowEntry(e, DEFAULT_SLOW_MS));
    }
    if (!search.trim()) return rows;
    const q = search.trim().toLowerCase();
    return rows.filter(
      (e) =>
        e.url.toLowerCase().includes(q) ||
        e.contentType.toLowerCase().includes(q) ||
        String(e.status).includes(q),
    );
  }, [analysis, search, slowOnly]);

  const sorted = useMemo<EntryRecord[]>(() => {
    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortField === "startedDateTime")
        cmp = a.startedDateTime.localeCompare(b.startedDateTime);
      else if (sortField === "url") cmp = a.url.localeCompare(b.url);
      else if (sortField === "status") cmp = a.status - b.status;
      else if (sortField === "contentType")
        cmp = a.contentType.localeCompare(b.contentType);
      else if (sortField === "contentSize") cmp = a.contentSize - b.contentSize;
      else if (sortField === "time") cmp = a.time - b.time;
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [filtered, sortField, sortDir]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const paginated = sorted.slice((page - 1) * pageSize, page * pageSize);

  const toggleSort = (field: SortField) => {
    if (sortField === field) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortField(field);
      setSortDir("asc");
    }
    setPage(1);
  };

  const perfStats = useMemo(() => {
    if (!analysis || !analysis.entries.length) return null;
    return computePerfStats(analysis.entries);
  }, [analysis]);

  const entryIndexMap = useMemo(() => {
    const map = new Map<EntryRecord, number>();
    if (!analysis) return map;
    analysis.entries.forEach((e, i) => map.set(e, i));
    return map;
  }, [analysis]);

  const slowest = useMemo(() => {
    if (!analysis) return [];
    return [...analysis.entries].sort((a, b) => b.time - a.time).slice(0, 10);
  }, [analysis]);

  const largest = useMemo(() => {
    if (!analysis) return [];
    return [...analysis.entries]
      .sort((a, b) => b.contentSize - a.contentSize)
      .slice(0, 10);
  }, [analysis]);

  const timingAvgs = useMemo(() => {
    if (!analysis || !analysis.entries.length) return null;
    return computeTimingAvgs(analysis.entries);
  }, [analysis]);

  const statusBreakdown = useMemo(() => {
    if (!analysis) return [];
    return Object.entries(analysis.statusCodeCounts)
      .map(([code, count]) => ({ code: Number(code), count }))
      .sort((a, b) => a.code - b.code);
  }, [analysis]);

  const contentTypeBreakdown = useMemo(() => {
    if (!analysis) return [];
    return Object.entries(analysis.contentTypeCounts)
      .map(([type, count]) => ({ type, count }))
      .sort((a, b) => b.count - a.count);
  }, [analysis]);

  const thClass =
    "py-3 px-4 text-left text-xs font-semibold text-slate-600 dark:text-slate-500 dark:text-slate-400 uppercase tracking-wider bg-slate-100 dark:bg-slate-900/60 cursor-pointer select-none hover:text-slate-800 dark:text-slate-200 transition-colors";

  if (isLoading) {
    return <LoadingState fullScreen message="Loading…" />;
  }

  if (notFound) {
    return (
      <PageShell back={{ href: "/", label: "Home" }} crumb="File">
        <EmptyState title="File not found." />
      </PageShell>
    );
  }
  if (!analysis) return null;

  const uniqueStatuses = Object.keys(analysis.statusCodeCounts).length;
  const uniqueContentTypes = Object.keys(analysis.contentTypeCounts).length;
  const crossOriginCount = analysis.entries.reduce(
    (n, e) => (isCrossOrigin(e) ? n + 1 : n),
    0,
  );

  return (
    <PageShell back={{ href: "/", label: "Home" }} crumb="File">
        {/* Title */}
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-slate-100 font-mono break-all">
            {analysis.fileName}
          </h2>
          <div className="flex items-center gap-3 mt-1 flex-wrap">
            <p className="text-slate-600 dark:text-slate-500 text-sm">
              File index {fileIndex}
              {domainFilterActive ? (
                <>
                  {" "}
                  · domain{" "}
                  <span className="font-mono text-slate-700 dark:text-slate-300">
                    {domain}
                  </span>
                  {unfilteredAnalyses[fileIndex] &&
                  unfilteredAnalyses[fileIndex].totalRequests !==
                    analysis.totalRequests
                    ? ` (${analysis.totalRequests.toLocaleString()} of ${unfilteredAnalyses[fileIndex].totalRequests.toLocaleString()} reqs)`
                    : null}
                </>
              ) : null}
            </p>
            {crossOriginCount > 0 && (
              <Link
                href={`/cors?file=${fileIndex}`}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-blue-600/40 dark:border-blue-400/40 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-500/10 text-xs font-medium transition-colors"
                title={`${crossOriginCount} cross-origin request${crossOriginCount === 1 ? "" : "s"} in this file`}
              >
                CORS Audit
                <span aria-hidden>→</span>
              </Link>
            )}
            <Link
              href={`/kv-search?file=${fileIndex}`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-blue-600/40 dark:border-blue-400/40 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-500/10 text-xs font-medium transition-colors"
              title="Search this file's headers and cookies"
            >
              Search Headers/Cookies
              <span aria-hidden>→</span>
            </Link>
            <Link
              href={`/waterfall?file=${fileIndex}`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-blue-600/40 dark:border-blue-400/40 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-500/10 text-xs font-medium transition-colors"
              title="Request waterfall for this file"
            >
              Waterfall
              <span aria-hidden>→</span>
            </Link>
            <Link
              href={`/slow?file=${fileIndex}`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-blue-600/40 dark:border-blue-400/40 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-500/10 text-xs font-medium transition-colors"
              title={`Slow responses (>${formatTime(DEFAULT_SLOW_MS)})`}
            >
              Slow
              {slowCount > 0 ? (
                <span className="inline-flex items-center justify-center min-w-[1.1rem] h-4 px-1 rounded-full bg-amber-500 text-white text-[10px] font-bold leading-none">
                  {slowCount}
                </span>
              ) : null}
              <span aria-hidden>→</span>
            </Link>
          </div>
        </div>

        {/* Stats bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[
            {
              label: "Total Requests",
              value: analysis.totalRequests.toLocaleString(),
            },
            {
              label: "Unique URLs",
              value: analysis.uniqueUrlCount.toLocaleString(),
            },
            { label: "Status Codes", value: uniqueStatuses.toLocaleString() },
            {
              label: "Content Types",
              value: uniqueContentTypes.toLocaleString(),
            },
          ].map(({ label, value }) => (
            <div
              key={label}
              className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl px-5 py-4"
            >
              <p className="text-xs text-slate-600 dark:text-slate-500 uppercase tracking-wider mb-1">
                {label}
              </p>
              <p className="text-2xl font-bold font-mono text-slate-900 dark:text-slate-100">
                {value}
              </p>
            </div>
          ))}
        </div>

        {/* Breakdowns */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Status Codes */}
          <div>
            <h3 className="text-base font-semibold text-slate-800 dark:text-slate-200 mb-3">
              Status Codes
            </h3>
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th className="py-2.5 px-4 text-left text-xs font-semibold text-slate-600 dark:text-slate-500 dark:text-slate-400 uppercase tracking-wider bg-slate-100 dark:bg-slate-900/60">
                      Code
                    </th>
                    <th className="py-2.5 px-4 text-right text-xs font-semibold text-slate-600 dark:text-slate-500 dark:text-slate-400 uppercase tracking-wider bg-slate-100 dark:bg-slate-900/60">
                      Count
                    </th>
                    <th className="py-2.5 px-4 text-right text-xs font-semibold text-slate-600 dark:text-slate-500 dark:text-slate-400 uppercase tracking-wider bg-slate-100 dark:bg-slate-900/60">
                      %
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {statusBreakdown.map(({ code, count }) => (
                    <tr
                      key={code}
                      className="border-t border-slate-200 dark:border-slate-700/50 hover:bg-slate-50 dark:bg-slate-800/50 transition-colors"
                    >
                      <td className="py-2.5 px-4">
                        <Link
                          href={`/details?type=status&value=${code}`}
                          className={`${statusColorClass(code)} hover:underline font-mono font-semibold text-sm`}
                        >
                          {code}
                        </Link>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-sm text-slate-700 dark:text-slate-300">
                        {count.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-sm text-slate-600 dark:text-slate-500 dark:text-slate-400">
                        {((count / analysis.totalRequests) * 100).toFixed(1)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Content Types */}
          <div>
            <h3 className="text-base font-semibold text-slate-800 dark:text-slate-200 mb-3">
              Content Types
            </h3>
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th className="py-2.5 px-4 text-left text-xs font-semibold text-slate-600 dark:text-slate-500 dark:text-slate-400 uppercase tracking-wider bg-slate-100 dark:bg-slate-900/60">
                      Type
                    </th>
                    <th className="py-2.5 px-4 text-right text-xs font-semibold text-slate-600 dark:text-slate-500 dark:text-slate-400 uppercase tracking-wider bg-slate-100 dark:bg-slate-900/60">
                      Count
                    </th>
                    <th className="py-2.5 px-4 text-right text-xs font-semibold text-slate-600 dark:text-slate-500 dark:text-slate-400 uppercase tracking-wider bg-slate-100 dark:bg-slate-900/60">
                      %
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {contentTypeBreakdown.map(({ type, count }) => (
                    <tr
                      key={type}
                      className="border-t border-slate-200 dark:border-slate-700/50 hover:bg-slate-50 dark:bg-slate-800/50 transition-colors"
                    >
                      <td className="py-2.5 px-4">
                        <Link
                          href={`/details?type=contentType&value=${encodeURIComponent(type)}`}
                          className="text-purple-600 dark:text-purple-400 hover:text-purple-700 dark:text-purple-300 hover:underline font-mono text-xs"
                        >
                          {type}
                        </Link>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-sm text-slate-700 dark:text-slate-300">
                        {count.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-sm text-slate-600 dark:text-slate-500 dark:text-slate-400">
                        {((count / analysis.totalRequests) * 100).toFixed(1)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* ── Section 1: Performance Summary ── */}
        {perfStats && (
          <div>
            <h3 className="text-base font-semibold text-slate-800 dark:text-slate-200 mb-3">
              Performance Summary
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
              {[
                {
                  label: "P50 (Median)",
                  value: formatTime(perfStats.p50),
                  sub: "response time",
                },
                {
                  label: "P95",
                  value: formatTime(perfStats.p95),
                  sub: "response time",
                },
                {
                  label: "P99",
                  value: formatTime(perfStats.p99),
                  sub: "response time",
                },
                {
                  label: "Error Rate",
                  value: `${perfStats.errorRate.toFixed(1)}%`,
                  sub: "status 0 / 4xx / 5xx",
                },
                {
                  label: "Total Transferred",
                  value: formatBytes(perfStats.totalBytes),
                  sub: "response bodies",
                },
              ].map(({ label, value, sub }) => (
                <div
                  key={label}
                  className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl px-5 py-4"
                >
                  <p className="text-xs text-slate-600 dark:text-slate-500 uppercase tracking-wider mb-1">
                    {label}
                  </p>
                  <p className="text-xl font-bold font-mono text-slate-900 dark:text-slate-100">
                    {value}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-500 dark:text-slate-600 mt-0.5">
                    {sub}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── Section 2: Slowest & Largest ── */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Slowest */}
          <div>
            <h3 className="text-base font-semibold text-slate-800 dark:text-slate-200 mb-3">
              Slowest Requests{" "}
              <span className="text-sm font-normal text-slate-600 dark:text-slate-500">
                top 10
              </span>
            </h3>
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
              {slowest.length === 0 ? (
                <p className="text-slate-600 dark:text-slate-500 dark:text-slate-600 text-sm px-4 py-6 text-center">
                  No data
                </p>
              ) : (
                (() => {
                  const maxTime = slowest[0].time;
                  return (
                    <table className="w-full border-collapse">
                      <tbody>
                        {slowest.map((e, i) => (
                          <tr
                            key={i}
                            className="border-t border-slate-200 dark:border-slate-700/50 hover:bg-slate-50 dark:bg-slate-800/50 transition-colors"
                          >
                            <td className="py-2 px-3 text-xs font-mono text-slate-600 dark:text-slate-500 dark:text-slate-400 w-6 text-right">
                              {i + 1}
                            </td>
                            <td className="py-2 px-3 max-w-[180px]">
                              <Link
                                href={`/compare?url=${encodeURIComponent(e.url)}`}
                                className="text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:text-blue-300 hover:underline font-mono text-xs block truncate"
                                title={e.url}
                              >
                                {e.url.length > 60
                                  ? e.url.slice(0, 60) + "…"
                                  : e.url}
                              </Link>
                              <div className="mt-1 h-1.5 rounded-full bg-slate-700/60 overflow-hidden w-full">
                                <div
                                  className="h-full rounded-full bg-amber-600 dark:bg-amber-500"
                                  style={{
                                    width: `${(e.time / maxTime) * 100}%`,
                                  }}
                                />
                              </div>
                            </td>
                            <td className="py-2 px-3 text-xs font-mono text-amber-600 dark:text-amber-400 text-right whitespace-nowrap">
                              {formatTime(e.time)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  );
                })()
              )}
            </div>
          </div>

          {/* Largest */}
          <div>
            <h3 className="text-base font-semibold text-slate-800 dark:text-slate-200 mb-3">
              Largest Resources{" "}
              <span className="text-sm font-normal text-slate-600 dark:text-slate-500">
                top 10
              </span>
            </h3>
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
              {largest.length === 0 ? (
                <p className="text-slate-600 dark:text-slate-500 dark:text-slate-600 text-sm px-4 py-6 text-center">
                  No data
                </p>
              ) : (
                (() => {
                  const maxSize = largest[0].contentSize;
                  return (
                    <table className="w-full border-collapse">
                      <tbody>
                        {largest.map((e, i) => (
                          <tr
                            key={i}
                            className="border-t border-slate-200 dark:border-slate-700/50 hover:bg-slate-50 dark:bg-slate-800/50 transition-colors"
                          >
                            <td className="py-2 px-3 text-xs font-mono text-slate-600 dark:text-slate-500 dark:text-slate-400 w-6 text-right">
                              {i + 1}
                            </td>
                            <td className="py-2 px-3 max-w-[180px]">
                              <Link
                                href={`/compare?url=${encodeURIComponent(e.url)}`}
                                className="text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:text-blue-300 hover:underline font-mono text-xs block truncate"
                                title={e.url}
                              >
                                {e.url.length > 60
                                  ? e.url.slice(0, 60) + "…"
                                  : e.url}
                              </Link>
                              <div className="mt-1 h-1.5 rounded-full bg-slate-700/60 overflow-hidden w-full">
                                <div
                                  className="h-full rounded-full bg-cyan-600 dark:bg-cyan-500"
                                  style={{
                                    width: `${maxSize > 0 ? (e.contentSize / maxSize) * 100 : 0}%`,
                                  }}
                                />
                              </div>
                            </td>
                            <td className="py-2 px-3 text-xs font-mono text-cyan-600 dark:text-cyan-400 text-right whitespace-nowrap">
                              {formatBytes(e.contentSize)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  );
                })()
              )}
            </div>
          </div>
        </div>

        {/* ── Section 3: Timing Breakdown ── */}
        {timingAvgs && timingAvgs.total > 0 && (
          <div>
            <h3 className="text-base font-semibold text-slate-800 dark:text-slate-200 mb-3">
              Avg Timing Breakdown
              <span className="ml-2 text-sm font-normal text-slate-600 dark:text-slate-500">
                per request phase
              </span>
            </h3>
            <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-5 space-y-4">
              {/* Stacked bar */}
              <div>
                <div className="flex h-5 rounded-lg overflow-hidden gap-px">
                  {TIMING_PHASES.map(({ key, label, bar }) => {
                    const val = timingAvgs.avgs[key];
                    const pct =
                      timingAvgs.total > 0 ? (val / timingAvgs.total) * 100 : 0;
                    if (pct < 0.5) return null;
                    return (
                      <div
                        key={key}
                        className={`${bar} transition-all`}
                        style={{ width: `${pct}%` }}
                        title={`${label}: ${formatTime(val)} (${pct.toFixed(1)}%)`}
                      />
                    );
                  })}
                </div>
              </div>
              {/* Legend + values */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                {TIMING_PHASES.map(({ key, label, text, dot }) => {
                  const val = timingAvgs.avgs[key];
                  const pct =
                    timingAvgs.total > 0 ? (val / timingAvgs.total) * 100 : 0;
                  return (
                    <div key={key} className="flex items-start gap-2">
                      <span
                        className={`mt-1 w-2.5 h-2.5 rounded-sm shrink-0 ${dot}`}
                      />
                      <div>
                        <p className="text-xs text-slate-600 dark:text-slate-500">
                          {label}
                        </p>
                        <p
                          className={`text-sm font-mono font-semibold ${text}`}
                        >
                          {formatTime(val)}
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-500 dark:text-slate-600">
                          {pct.toFixed(1)}%
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-500 dark:text-slate-600">
                Averages across {analysis.totalRequests.toLocaleString()}{" "}
                requests. TTFB = server think time (wait phase). Phases with
                &lt;0.5% share are hidden from bar.
              </p>
            </div>
          </div>
        )}

        {/* Entry Table */}
        <div>
          <div className="flex items-center justify-between mb-3 flex-wrap gap-3">
            <h3 className="text-base font-semibold text-slate-800 dark:text-slate-200">
              All Requests
              <span className="ml-2 text-sm font-normal text-slate-600 dark:text-slate-500">
                {filtered.length.toLocaleString()} entries
              </span>
            </h3>
            <div className="flex items-center gap-3 flex-wrap">
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={slowOnly}
                  onChange={(e) => {
                    setSlowOnly(e.target.checked);
                    setPage(1);
                  }}
                  className="accent-amber-600"
                />
                Slow only (&gt;{formatTime(DEFAULT_SLOW_MS)})
                {slowCount > 0 && (
                  <span className="text-amber-700 dark:text-amber-400 font-mono">
                    {slowCount}
                  </span>
                )}
              </label>
              <input
                type="text"
                placeholder="Filter by URL, status, content type..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-4 py-2 text-sm text-slate-800 dark:text-slate-200 placeholder-slate-500 focus:outline-none focus:border-blue-500 w-72"
              />
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th
                    className={thClass}
                    onClick={() => toggleSort("startedDateTime")}
                  >
                    Start Time{" "}
                    <SortIcon
                      active={sortField === "startedDateTime"}
                      dir={sortDir}
                    />
                  </th>
                  <th className={thClass} onClick={() => toggleSort("url")}>
                    URL <SortIcon active={sortField === "url"} dir={sortDir} />
                  </th>
                  <th className={thClass} onClick={() => toggleSort("status")}>
                    Status{" "}
                    <SortIcon active={sortField === "status"} dir={sortDir} />
                  </th>
                  <th
                    className={thClass}
                    onClick={() => toggleSort("contentType")}
                  >
                    Content Type{" "}
                    <SortIcon
                      active={sortField === "contentType"}
                      dir={sortDir}
                    />
                  </th>
                  <th
                    className={thClass}
                    onClick={() => toggleSort("contentSize")}
                  >
                    Size{" "}
                    <SortIcon
                      active={sortField === "contentSize"}
                      dir={sortDir}
                    />
                  </th>
                  <th className={thClass} onClick={() => toggleSort("time")}>
                    Time{" "}
                    <SortIcon active={sortField === "time"} dir={sortDir} />
                  </th>
                </tr>
              </thead>
              <tbody>
                {paginated.map((e, i) => (
                  <tr
                    key={i}
                    className="hover:bg-slate-50 dark:bg-slate-800/50 transition-colors border-t border-slate-200 dark:border-slate-700/50"
                  >
                    <td
                      className="py-2.5 px-4 text-sm font-mono text-slate-700 dark:text-slate-300"
                      title={e.startedDateTime}
                    >
                      {new Date(e.startedDateTime).toLocaleString("en-US", {
                        timeZone: "UTC",
                      })}{" "}
                      GMT
                    </td>
                    <td className="py-2.5 px-4 text-sm max-w-xs">
                      <Link
                        href={`/entry/${e.harFileIndex}/${entryIndexMap.get(e) ?? 0}`}
                        className="text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:text-blue-300 hover:underline font-mono text-xs break-all"
                        title={e.url}
                      >
                        {e.url.length > 80 ? e.url.slice(0, 80) + "…" : e.url}
                      </Link>
                    </td>
                    <td className="py-2.5 px-4 text-sm">
                      <Link href={`/details?type=status&value=${e.status}`}>
                        <StatusBadge code={e.status} />
                      </Link>
                    </td>
                    <td className="py-2.5 px-4 text-sm">
                      <Link
                        href={`/details?type=contentType&value=${encodeURIComponent(e.contentType)}`}
                        className="text-purple-600 dark:text-purple-400 hover:text-purple-700 dark:text-purple-300 hover:underline font-mono text-xs"
                      >
                        {e.contentType}
                      </Link>
                    </td>
                    <td className="py-2.5 px-4 text-sm font-mono text-slate-700 dark:text-slate-300 text-right">
                      {formatBytes(e.contentSize)}
                    </td>
                    <td className="py-2.5 px-4 text-sm font-mono text-slate-700 dark:text-slate-300 text-right">
                      {formatTime(e.time)}
                    </td>
                  </tr>
                ))}
                {paginated.length === 0 && (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-12 text-center text-slate-600 dark:text-slate-500"
                    >
                      No entries found
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between text-sm text-slate-600 dark:text-slate-500 dark:text-slate-400 mt-4">
              <span>
                Showing {((page - 1) * pageSize + 1).toLocaleString()}–
                {Math.min(page * pageSize, sorted.length).toLocaleString()} of{" "}
                {sorted.length.toLocaleString()}
              </span>
              <div className="flex gap-2">
                <button
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page === 1}
                  className="px-3 py-1.5 rounded bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  Previous
                </button>
                <span className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded">
                  {page} / {totalPages}
                </span>
                <button
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page === totalPages}
                  className="px-3 py-1.5 rounded bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
    </PageShell>
  );
}
