"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import StatusBadge from "@/components/StatusBadge";
import HeaderDiffView from "@/components/HeaderDiffView";
import { formatTime } from "@/utils/harParser";
import {
  analyzeFileRedirects,
  findChainForEntry,
  type HopDelta,
  type RedirectChain,
  type RedirectHop,
} from "@/utils/redirectAnalysis";
import type { EntryRecord } from "@/types/har";

interface RedirectChainCardProps {
  entries: EntryRecord[];
  harFileIndex: number;
  harFileName: string;
  indexInFile: number;
}

export function RedirectChainCard({
  entries,
  harFileIndex,
  harFileName,
  indexInFile,
}: RedirectChainCardProps) {
  const chain = useMemo(() => {
    const fileReport = analyzeFileRedirects(
      entries,
      harFileIndex,
      harFileName,
    );
    const report = {
      files: [fileReport],
      chains: fileReport.chains,
      chainCount: fileReport.chains.length,
      hopCount: fileReport.hopCount,
      brokenCount: fileReport.brokenCount,
    };
    return findChainForEntry(report, harFileIndex, indexInFile);
  }, [entries, harFileIndex, harFileName, indexInFile]);

  if (!chain) return null;

  return <RedirectChainPanel chain={chain} currentIndex={indexInFile} />;
}

/** Shared timeline used by entry detail and the /redirects hub. */
export function RedirectChainPanel({
  chain,
  currentIndex,
}: {
  chain: RedirectChain;
  currentIndex?: number | null;
}) {
  const [expandedDelta, setExpandedDelta] = useState<number | null>(null);

  const startUrl = chain.hops[0]?.entry.url ?? "";
  const endUrl = chain.hops[chain.hops.length - 1]?.entry.url ?? "";

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
            Redirect chain
          </h3>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-500">
            {chain.hops.length} hop{chain.hops.length === 1 ? "" : "s"}
            {" · "}
            {formatTime(chain.totalTimeMs)} total
            {chain.broken ? " · follow-up missing from HAR" : ""}
          </p>
          {startUrl !== endUrl && (
            <p className="mt-1 text-xs font-mono text-slate-600 dark:text-slate-400 break-all">
              {truncateUrl(startUrl)} → {truncateUrl(endUrl)}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {chain.broken && (
            <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
              Broken chain
            </span>
          )}
          <Link
            href={`/redirects?file=${chain.harFileIndex}&expand=${encodeURIComponent(chain.id)}`}
            className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
          >
            View in Redirects →
          </Link>
        </div>
      </div>

      <ol className="divide-y divide-slate-200 dark:divide-slate-800">
        {chain.hops.map((hop, i) => {
          const delta = i > 0 ? chain.deltas[i - 1] : null;
          return (
            <li key={hop.indexInFile}>
              {delta && (
                <DeltaSummary
                  delta={delta}
                  hopIndex={i}
                  expanded={expandedDelta === i}
                  onToggle={() =>
                    setExpandedDelta((cur) => (cur === i ? null : i))
                  }
                />
              )}
              <HopRow
                hop={hop}
                step={i + 1}
                isCurrent={
                  currentIndex != null && hop.indexInFile === currentIndex
                }
                isFinal={!hop.isRedirect && i === chain.hops.length - 1}
              />
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function HopRow({
  hop,
  step,
  isCurrent,
  isFinal,
}: {
  hop: RedirectHop;
  step: number;
  isCurrent: boolean;
  isFinal: boolean;
}) {
  const { entry } = hop;
  return (
    <div
      className={`px-5 py-3 flex flex-wrap items-start gap-3 ${
        isCurrent
          ? "bg-blue-50/70 dark:bg-blue-950/30"
          : "bg-transparent"
      }`}
    >
      <span className="mt-0.5 inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 shrink-0">
        {step}
      </span>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-mono font-semibold text-slate-700 dark:text-slate-300">
            {entry.method || "(no method)"}
          </span>
          <StatusBadge code={entry.status} />
          {isCurrent && (
            <span className="text-[10px] uppercase tracking-wide font-semibold text-blue-600 dark:text-blue-400">
              this entry
            </span>
          )}
          {isFinal && (
            <span className="text-[10px] uppercase tracking-wide font-semibold text-emerald-600 dark:text-emerald-400">
              final
            </span>
          )}
          <span className="text-xs font-mono text-slate-500 dark:text-slate-500">
            {formatTime(entry.time)}
          </span>
        </div>
        <Link
          href={`/entry/${entry.harFileIndex}/${hop.indexInFile}`}
          className="text-sm font-mono text-blue-600 dark:text-blue-400 hover:underline break-all"
        >
          {entry.url}
        </Link>
        {hop.isRedirect && hop.targetUrl && (
          <p className="text-xs text-slate-600 dark:text-slate-500">
            Location:{" "}
            <span className="font-mono break-all">{hop.targetUrl}</span>
          </p>
        )}
        {hop.isRedirect && !hop.targetUrl && (
          <p className="text-xs text-amber-700 dark:text-amber-400">
            No Location / redirectURL on this response
          </p>
        )}
      </div>
    </div>
  );
}

function DeltaSummary({
  delta,
  hopIndex,
  expanded,
  onToggle,
}: {
  delta: HopDelta;
  hopIndex: number;
  expanded: boolean;
  onToggle: () => void;
}) {
  const changeCount =
    countChanges(delta.headerDiff.requestHeaders) +
    countChanges(delta.headerDiff.responseHeaders) +
    countChanges(delta.headerDiff.requestCookies) +
    countChanges(delta.headerDiff.responseCookies);

  const chips: string[] = [];
  if (delta.urlChanged) chips.push("URL");
  if (delta.methodChanged) chips.push("method");
  if (changeCount > 0) {
    chips.push(
      `${changeCount} header/cookie change${changeCount === 1 ? "" : "s"}`,
    );
  }

  return (
    <div className="bg-slate-50 dark:bg-slate-900/50 border-y border-slate-200/80 dark:border-slate-800/80">
      <button
        type="button"
        onClick={onToggle}
        className="w-full px-5 py-2 flex items-center gap-2 text-left text-xs text-slate-600 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-slate-800/40 transition-colors"
        aria-expanded={expanded}
      >
        <span
          className={`inline-block transition-transform ${expanded ? "rotate-90" : ""}`}
        >
          ▸
        </span>
        <span className="font-medium text-slate-700 dark:text-slate-300">
          Δ hop {hopIndex} → {hopIndex + 1}
        </span>
        {chips.length === 0 ? (
          <span className="text-emerald-600 dark:text-emerald-400">
            no header/cookie/URL/method changes
          </span>
        ) : (
          <span className="flex flex-wrap gap-1.5">
            {chips.map((c) => (
              <span
                key={c}
                className="inline-flex px-1.5 py-0.5 rounded bg-amber-100/80 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
              >
                {c}
              </span>
            ))}
          </span>
        )}
      </button>
      {expanded && (
        <div className="px-5 pb-4">
          <HeaderDiffView result={delta.headerDiff} />
        </div>
      )}
    </div>
  );
}

function countChanges(
  entries: { kind: string }[],
): number {
  return entries.filter((e) => e.kind !== "equal").length;
}

function truncateUrl(url: string, max = 64): string {
  return url.length > max ? url.slice(0, max) + "…" : url;
}
