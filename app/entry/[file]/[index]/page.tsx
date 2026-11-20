"use client";

import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import StatusBadge from "@/components/StatusBadge";
import { ContentTypeSummary } from "@/components/shared/ContentTypeDisplay";
import { useHarStore } from "@/hooks/useHarStore";
import { formatBytes, formatTime } from "@/utils/harParser";
import {
  compareEntryToFile,
  findHeader,
  getEntryByPosition,
  parseUrlQuery,
  reusedConnection,
  throughputKBps,
  type EntryComparison,
  type SizeRank,
  type TimeRank,
} from "@/utils/entryStats";
import {
  isBinaryMimeType,
  hasCapturedResponseBody,
  TRUNCATION_LIMIT,
} from "@/utils/contentDiff";
import { looksLikeBase64, decodeBase64ToText } from "@/utils/base64";
import { buildCurlCommand } from "@/utils/curlCommand";
import { normalizeTiming } from "@/utils/perfStats";
import { TIMING_PHASES } from "@/components/timingPhases";
import { PageShell } from "@/components/shell/PageShell";
import { EmptyState } from "@/components/shell/EmptyState";
import { LoadingState } from "@/components/shell/LoadingState";
import { useEntryBody } from "@/hooks/useEntryBody";
import { RedirectChainCard } from "@/components/redirects/RedirectChainCard";
import type { EntryRecord, HarHeader } from "@/types/har";

export default function EntryDetailPage() {
  return (
    <Suspense fallback={<LoadingState fullScreen message="Loading…" />}>
      <EntryDetailPageContent />
    </Suspense>
  );
}

function EntryDetailPageContent() {
  const params = useParams<{ file: string; index: string }>();
  const fileIndex = Number(params.file);
  const indexInFile = Number(params.index);

  const { store, isLoading } = useHarStore();

  if (isLoading) {
    return <LoadingState fullScreen message="Loading…" />;
  }

  if (!store || store.analyses.length === 0) {
    return (
      <Shell>
        <NotFound
          title="No HAR loaded"
          message="Load a HAR file from the home page to view entry details."
        />
      </Shell>
    );
  }

  const analysis =
    Number.isInteger(fileIndex) && fileIndex >= 0
      ? store.analyses[fileIndex]
      : null;
  if (!analysis) {
    return (
      <Shell>
        <NotFound
          title="File not loaded"
          message={`No HAR file at index ${params.file}.`}
        />
      </Shell>
    );
  }

  const entry = getEntryByPosition(store, fileIndex, indexInFile);
  if (!entry) {
    return (
      <Shell>
        <NotFound
          title="Entry not found"
          message={`No entry at position ${params.index} in ${analysis.fileName} (this file has ${analysis.entries.length} entries).`}
          extra={
            <Link
              href={`/file/${fileIndex}`}
              className="text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:text-blue-300 underline text-sm"
            >
              Browse this file's entries →
            </Link>
          }
        />
      </Shell>
    );
  }

  const comparison =
    analysis.entries.length > 1
      ? compareEntryToFile(entry, analysis.entries)
      : null;

  return (
    <Shell>
      <TitleBlock
        entry={entry}
        fileIndex={fileIndex}
        indexInFile={indexInFile}
        fileName={analysis.fileName}
      />
      <SummaryCard entry={entry} />
      <RedirectChainCard
        entries={analysis.entries}
        harFileIndex={fileIndex}
        harFileName={analysis.fileName}
        indexInFile={indexInFile}
      />
      <PerformanceCard entry={entry} comparison={comparison} />
      <RequestCard entry={entry} />
      <CurlCard entry={entry} />
      <ResponseCard entry={entry} />
      <ContentCard entry={entry} />
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <PageShell
      back={{ href: "/", label: "Home" }}
      crumb="Entry"
      mainClassName="space-y-6"
    >
      {children}
    </PageShell>
  );
}

function NotFound({
  title,
  message,
  extra,
}: {
  title: string;
  message: string;
  extra?: React.ReactNode;
}) {
  return (
    <EmptyState
      title={title}
      description={message}
      action={
        <div className="pt-2 flex items-center justify-center gap-4">
          <Link
            href="/"
            className="text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:text-blue-300 underline text-sm"
          >
            ← Back to upload
          </Link>
          {extra}
        </div>
      }
    />
  );
}

function TitleBlock({
  entry,
  fileIndex,
  indexInFile,
  fileName,
}: {
  entry: EntryRecord;
  fileIndex: number;
  indexInFile: number;
  fileName: string;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 flex-wrap text-xs">
        <Link
          href={`/file/${fileIndex}`}
          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60 font-mono break-all"
          title={fileName}
        >
          {fileName}
        </Link>
        <span className="text-slate-500 dark:text-slate-600">·</span>
        <span className="font-mono text-slate-600 dark:text-slate-500">
          entry #{indexInFile}
        </span>
      </div>
      <div className="flex items-center gap-3 flex-wrap">
        <span className="text-sm font-mono font-semibold text-slate-700 dark:text-slate-300">
          {entry.method}
        </span>
        <StatusBadge code={entry.status} />
        {entry.statusText && (
          <span className="text-xs font-mono text-slate-600 dark:text-slate-500">
            {entry.statusText}
          </span>
        )}
      </div>
      <h2 className="text-lg sm:text-xl font-mono text-slate-900 dark:text-slate-100 break-all leading-snug">
        {entry.url}
      </h2>
    </div>
  );
}

function SummaryCard({ entry }: { entry: EntryRecord }) {
  const started = entry.startedDateTime
    ? `${new Date(entry.startedDateTime).toLocaleString("en-US", { timeZone: "UTC" })} UTC`
    : "—";
  const rows: Array<{ label: string; value: React.ReactNode }> = [
    {
      label: "Method",
      value: <span className="font-mono">{entry.method}</span>,
    },
    {
      label: "Status",
      value: (
        <span className="font-mono">
          {entry.status}
          {entry.statusText ? ` ${entry.statusText}` : ""}
        </span>
      ),
    },
    {
      label: "Content-Type",
      value: <ContentTypeSummary entry={entry} />,
    },
    {
      label: "Size",
      value: (
        <span className="font-mono">{formatBytes(entry.contentSize)}</span>
      ),
    },
    {
      label: "Total time",
      value: <span className="font-mono">{formatTime(entry.time)}</span>,
    },
    {
      label: "Server IP",
      value: <span className="font-mono">{entry.serverIPAddress || "—"}</span>,
    },
    { label: "Started", value: <span className="font-mono">{started}</span> },
  ];
  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40">
      <header className="px-5 py-3 border-b border-slate-200 dark:border-slate-800">
        <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
          Summary
        </h3>
      </header>
      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 px-5 py-4 text-sm">
        {rows.map(({ label, value }) => (
          <div key={label} className="flex flex-col gap-0.5">
            <dt className="text-xs text-slate-600 dark:text-slate-500 uppercase tracking-wider">
              {label}
            </dt>
            <dd className="text-slate-800 dark:text-slate-200">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function PerformanceCard({
  entry,
  comparison,
}: {
  entry: EntryRecord;
  comparison: EntryComparison | null;
}) {
  const timings = entry.timings;
  const total = TIMING_PHASES.reduce(
    (s, { key }) => s + normalizeTiming(timings[key]),
    0,
  );
  const throughput = throughputKBps(entry);
  const reused = reusedConnection(timings);
  const cacheControl = findHeader(entry.responseHeaders, "Cache-Control");
  const fromCacheHeader = findHeader(entry.responseHeaders, "X-From-Cache");

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40">
      <header className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
          Performance
        </h3>
        <span className="text-xs font-mono text-slate-600 dark:text-slate-500">
          {formatTime(entry.time)} total
        </span>
      </header>
      <div className="px-5 py-4 space-y-4">
        {total <= 0 ? (
          <p className="text-slate-600 dark:text-slate-500 text-xs italic">
            No timing data available.
          </p>
        ) : (
          <>
            <StackedTimingBar timings={timings} total={total} />
            <TimingPhaseGrid timings={timings} total={total} />
          </>
        )}
        <HintsRow
          reused={reused}
          throughput={throughput}
          cacheControl={cacheControl}
          fromCacheHeader={fromCacheHeader}
        />
        {comparison && <ContextStrip entry={entry} comparison={comparison} />}
      </div>
    </section>
  );
}

function StackedTimingBar({
  timings,
  total,
}: {
  timings: EntryRecord["timings"];
  total: number;
}) {
  return (
    <div className="flex h-4 rounded overflow-hidden gap-px">
      {TIMING_PHASES.map(({ key, label, bar }) => {
        const ms = normalizeTiming(timings[key]);
        const pct = (ms / total) * 100;
        if (pct < 0.5) return null;
        return (
          <div
            key={key}
            className={`${bar} transition-all`}
            style={{ width: `${pct}%` }}
            title={`${label}: ${formatTime(ms)} (${pct.toFixed(1)}%)`}
          />
        );
      })}
    </div>
  );
}

function TimingPhaseGrid({
  timings,
  total,
}: {
  timings: EntryRecord["timings"];
  total: number;
}) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
      {TIMING_PHASES.map(({ key, label, text, dot }) => {
        const raw = timings[key];
        const ms = normalizeTiming(raw);
        const pct = total > 0 ? (ms / total) * 100 : 0;
        const missing = typeof raw !== "number" || raw < 0;
        return (
          <div key={key} className="flex items-start gap-2">
            <span className={`mt-1 w-2.5 h-2.5 rounded-sm shrink-0 ${dot}`} />
            <div>
              <p className="text-xs text-slate-600 dark:text-slate-500">
                {label}
              </p>
              <p className={`text-sm font-mono font-semibold ${text}`}>
                {missing ? "—" : formatTime(ms)}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-600">
                {missing ? "—" : `${pct.toFixed(1)}%`}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function HintsRow({
  reused,
  throughput,
  cacheControl,
  fromCacheHeader,
}: {
  reused: boolean;
  throughput: number | null;
  cacheControl: string | null;
  fromCacheHeader: string | null;
}) {
  const chips: React.ReactNode[] = [];
  chips.push(
    <Chip
      key="conn"
      tone={reused ? "green" : "slate"}
      label={reused ? "Reused connection" : "New connection"}
    />,
  );
  if (throughput !== null) {
    chips.push(
      <Chip
        key="throughput"
        tone="slate"
        label={`${throughput.toFixed(1)} KB/s`}
      />,
    );
  }
  if (cacheControl) {
    chips.push(
      <Chip
        key="cache-control"
        tone="slate"
        label={`Cache-Control: ${cacheControl}`}
      />,
    );
  }
  if (fromCacheHeader) {
    chips.push(<Chip key="from-cache" tone="amber" label="From cache" />);
  }
  return <div className="flex flex-wrap gap-2">{chips}</div>;
}

function ContextStrip({
  entry,
  comparison,
}: {
  entry: EntryRecord;
  comparison: EntryComparison | null;
}) {
  if (!comparison || comparison.samples === 0) return null;
  return (
    <div className="border-t border-slate-200 dark:border-slate-800 pt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-slate-600 dark:text-slate-500 uppercase tracking-wider">
          Time
        </span>
        <Chip
          tone={TIME_TONE[comparison.timeRank]}
          label={TIME_LABEL[comparison.timeRank]}
        />
        <span className="font-mono text-slate-600 dark:text-slate-500">
          {formatTime(entry.time)} · file P50 {formatTime(comparison.p50)} · P95{" "}
          {formatTime(comparison.p95)} · P99 {formatTime(comparison.p99)} ·{" "}
          {comparison.samples} samples
        </span>
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-slate-600 dark:text-slate-500 uppercase tracking-wider">
          Size
        </span>
        <Chip
          tone={SIZE_TONE[comparison.sizeRank]}
          label={SIZE_LABEL[comparison.sizeRank]}
        />
        <span className="font-mono text-slate-600 dark:text-slate-500">
          {formatBytes(entry.contentSize)} · file median{" "}
          {formatBytes(comparison.medianSize)} · P90{" "}
          {formatBytes(comparison.p90Size)}
        </span>
      </div>
    </div>
  );
}

type ChipTone = "green" | "slate" | "amber" | "red";

function Chip({ tone, label }: { tone: ChipTone; label: string }) {
  const toneClass = CHIP_TONES[tone];
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${toneClass}`}
    >
      {label}
    </span>
  );
}

const CHIP_TONES: Record<ChipTone, string> = {
  green: "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300",
  slate: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  amber: "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300",
  red: "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300",
};

const TIME_LABEL: Record<TimeRank, string> = {
  "faster-than-p50": "Faster than median",
  "between-p50-p95": "Typical (P50–P95)",
  "slower-than-p95": "Slower than P95",
  "slower-than-p99": "Slower than P99",
};

const TIME_TONE: Record<TimeRank, ChipTone> = {
  "faster-than-p50": "green",
  "between-p50-p95": "slate",
  "slower-than-p95": "amber",
  "slower-than-p99": "red",
};

const SIZE_LABEL: Record<SizeRank, string> = {
  "below-median": "Below median",
  "above-median": "Above median",
  "top-decile": "Top 10% by size",
};

const SIZE_TONE: Record<SizeRank, ChipTone> = {
  "below-median": "green",
  "above-median": "amber",
  "top-decile": "red",
};

function RequestCard({ entry }: { entry: EntryRecord }) {
  const query = useMemo(() => parseUrlQuery(entry.url), [entry.url]);
  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40">
      <header className="px-5 py-3 border-b border-slate-200 dark:border-slate-800">
        <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
          Request
        </h3>
      </header>
      <div className="px-5 py-4 space-y-5">
        <KvSubsection title="Headers" count={entry.requestHeaders.length}>
          <HeaderTable headers={entry.requestHeaders} />
        </KvSubsection>
        <KvSubsection title="Cookies" count={entry.requestCookies.length}>
          <CookieTable cookies={entry.requestCookies} />
        </KvSubsection>
        <KvSubsection title="Query string" count={query.length}>
          <CookieTable cookies={query} emptyLabel="No query string." />
        </KvSubsection>
      </div>
    </section>
  );
}

function ResponseCard({ entry }: { entry: EntryRecord }) {
  const setCookieRaw = useMemo(
    () =>
      entry.responseHeaders.filter(
        (h) => h.name.toLowerCase() === "set-cookie",
      ),
    [entry.responseHeaders],
  );
  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40">
      <header className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
          Response
        </h3>
        <span className="text-xs font-mono text-slate-600 dark:text-slate-500">
          {entry.status}
          {entry.statusText ? ` ${entry.statusText}` : ""}
        </span>
      </header>
      <div className="px-5 py-4 space-y-5">
        <KvSubsection title="Headers" count={entry.responseHeaders.length}>
          <HeaderTable headers={entry.responseHeaders} />
        </KvSubsection>
        <KvSubsection title="Cookies" count={entry.responseCookies.length}>
          <CookieTable cookies={entry.responseCookies} />
        </KvSubsection>
        {setCookieRaw.length > 0 && (
          <KvSubsection
            title="Set-Cookie (raw)"
            count={setCookieRaw.length}
            note="Full header values including attributes (Path, HttpOnly, …) that the parsed cookies list omits."
          >
            <ul className="space-y-1.5">
              {setCookieRaw.map((h, i) => (
                <li
                  key={i}
                  className="px-2.5 py-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 font-mono text-xs text-slate-800 dark:text-slate-200 break-all"
                >
                  {h.value}
                </li>
              ))}
            </ul>
          </KvSubsection>
        )}
      </div>
    </section>
  );
}

function CurlCard({ entry }: { entry: EntryRecord }) {
  const [open, setOpen] = useState(false);
  const curl = useMemo(() => buildCurlCommand(entry), [entry]);

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-5 py-3 text-left group"
        aria-expanded={open}
      >
        <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider group-hover:text-blue-700 dark:group-hover:text-blue-300 transition-colors">
          cURL Command
        </h3>
        <span className="text-xs text-slate-500 dark:text-slate-500">
          {open ? "Hide" : "Show"}
        </span>
      </button>
      {open && (
        <div className="border-t border-slate-200 dark:border-slate-800 px-5 py-4 space-y-3">
          <p className="text-xs text-slate-600 dark:text-slate-500">
            Reproduces this request. Paste into your terminal.
            {entry.method !== "GET" && (
              <span className="ml-1 text-amber-600 dark:text-amber-400">
                Request body was not captured — add{" "}
                <code className="font-mono">--data</code> or{" "}
                <code className="font-mono">--data-binary</code> if needed.
              </span>
            )}
          </p>
          <div className="flex items-center justify-end">
            <CopyButton text={curl} />
          </div>
          <pre className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded p-3 overflow-x-auto text-xs font-mono text-slate-800 dark:text-slate-200 whitespace-pre">
            {curl}
          </pre>
        </div>
      )}
    </section>
  );
}

function ContentCard({ entry }: { entry: EntryRecord }) {
  const binaryMime = isBinaryMimeType(entry);
  const { body: loaded, loading } = useEntryBody(entry);
  const body = loaded ?? "";
  const [showFull, setShowFull] = useState(false);
  const [decode, setDecode] = useState(false);

  // Only offer base64 decoding for non-binary bodies that actually look like
  // base64 and decode to valid UTF-8 text. Memoized because the check decodes.
  const decoded = useMemo(
    () => (binaryMime || !body ? null : decodeBase64ToText(body)),
    [binaryMime, body],
  );
  const canDecode = useMemo(
    () => !binaryMime && !!body && looksLikeBase64(body),
    [binaryMime, body],
  );

  // When decoding is on and possible, the displayed/copied content is the
  // decoded text; otherwise it's the raw body.
  const displaySource = decode && canDecode && decoded !== null ? decoded : body;
  const fullLength = displaySource.length;
  const truncated = !showFull && fullLength > TRUNCATION_LIMIT;
  const text = truncated ? displaySource.slice(0, TRUNCATION_LIMIT) : displaySource;

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40">
      <header className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
          Content
        </h3>
        <span className="text-xs font-mono text-slate-600 dark:text-slate-500">
          {entry.contentType || "—"} · {formatBytes(entry.contentSize)}
        </span>
      </header>
      <div className="px-5 py-4 space-y-3">
        {loading ? (
          <p className="text-slate-600 dark:text-slate-500 text-xs italic">
            Loading response body…
          </p>
        ) : binaryMime || !body ? (
          <p className="text-slate-600 dark:text-slate-500 text-xs italic">
            {binaryMime && hasCapturedResponseBody(entry)
              ? "Binary content (image, font, audio, video, …) — body not displayed."
              : entry.contentSize > 0
                ? `Response body text not captured in this HAR (${formatBytes(entry.contentSize)} reported on the wire). Re-export with content to view or diff.`
                : "No response body captured for this entry."}
          </p>
        ) : (
          <>
            <div className="flex items-center justify-between gap-3 flex-wrap text-xs">
              <span className="text-slate-600 dark:text-slate-500 font-mono">
                {truncated
                  ? `Showing first ${TRUNCATION_LIMIT.toLocaleString()} of ${fullLength.toLocaleString()} chars`
                  : `${fullLength.toLocaleString()} chars`}
                {decode && canDecode && decoded !== null ? " · decoded" : ""}
              </span>
              <div className="flex items-center gap-2">
                {canDecode && (
                  <button
                    type="button"
                    onClick={() => setDecode((v) => !v)}
                    aria-pressed={decode}
                    title="This body looks like base64-encoded text. Toggle to decode it."
                    className={`px-2 py-0.5 rounded border ${
                      decode
                        ? "border-blue-500 bg-blue-600 text-white"
                        : "border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                    }`}
                  >
                    {decode ? "Show base64" : "Decode base64"}
                  </button>
                )}
                {fullLength > TRUNCATION_LIMIT && (
                  <button
                    type="button"
                    onClick={() => setShowFull((v) => !v)}
                    className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                  >
                    {showFull ? "Show truncated" : "Show full"}
                  </button>
                )}
                <CopyButton text={displaySource} />
              </div>
            </div>
            <pre className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded p-3 max-h-[32rem] overflow-auto text-xs font-mono text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-all">
              {text}
            </pre>
          </>
        )}
      </div>
    </section>
  );
}

function KvSubsection({
  title,
  count,
  note,
  children,
}: {
  title: string;
  count: number;
  note?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className="flex items-baseline gap-2 mb-2">
        <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
          {title}
        </h4>
        <span className="text-xs font-mono text-slate-600 dark:text-slate-500">
          {count}
        </span>
      </div>
      {note && (
        <p className="text-xs text-slate-600 dark:text-slate-500 mb-2">
          {note}
        </p>
      )}
      {children}
    </div>
  );
}

function HeaderTable({ headers }: { headers: HarHeader[] }) {
  const [sortAsc, setSortAsc] = useState(false);
  const rows = useMemo(() => {
    if (!sortAsc) return headers;
    return [...headers].sort((a, b) =>
      a.name.toLowerCase().localeCompare(b.name.toLowerCase()),
    );
  }, [headers, sortAsc]);
  if (!headers.length) {
    return (
      <p className="text-xs text-slate-600 dark:text-slate-500 italic">None.</p>
    );
  }
  return (
    <div className="overflow-x-auto rounded border border-slate-200 dark:border-slate-800">
      <table className="w-full text-xs">
        <thead className="bg-slate-100 dark:bg-slate-900/70 text-slate-700 dark:text-slate-300">
          <tr>
            <th className="text-left px-3 py-1.5 font-medium w-1/3">
              <button
                type="button"
                onClick={() => setSortAsc((v) => !v)}
                className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
                title={
                  sortAsc
                    ? "Sorted a–z (click for HAR order)"
                    : "HAR order (click to sort a–z)"
                }
              >
                Name
                <span className="text-slate-500 dark:text-slate-600">
                  {sortAsc ? "↑" : "↕"}
                </span>
              </button>
            </th>
            <th className="text-left px-3 py-1.5 font-medium">Value</th>
          </tr>
        </thead>
        <tbody className="font-mono text-slate-800 dark:text-slate-200">
          {rows.map((h, i) => (
            <tr
              key={i}
              className="border-t border-slate-200 dark:border-slate-800 align-top"
            >
              <td className="px-3 py-1.5 break-all">{h.name}</td>
              <td className="px-3 py-1.5 break-all">{h.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CookieTable({
  cookies,
  emptyLabel = "None.",
}: {
  cookies: Array<{ name: string; value: string }>;
  emptyLabel?: string;
}) {
  if (!cookies.length) {
    return (
      <p className="text-xs text-slate-600 dark:text-slate-500 italic">
        {emptyLabel}
      </p>
    );
  }
  return (
    <div className="overflow-x-auto rounded border border-slate-200 dark:border-slate-800">
      <table className="w-full text-xs">
        <thead className="bg-slate-100 dark:bg-slate-900/70 text-slate-700 dark:text-slate-300">
          <tr>
            <th className="text-left px-3 py-1.5 font-medium w-1/3">Name</th>
            <th className="text-left px-3 py-1.5 font-medium">Value</th>
          </tr>
        </thead>
        <tbody className="font-mono text-slate-800 dark:text-slate-200">
          {cookies.map((c, i) => (
            <tr
              key={i}
              className="border-t border-slate-200 dark:border-slate-800 align-top"
            >
              <td className="px-3 py-1.5 break-all">{c.name}</td>
              <td className="px-3 py-1.5 break-all">{c.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const handleClick = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard API can be blocked (insecure context, permissions); silently no-op.
    }
  };
  return (
    <button
      type="button"
      onClick={handleClick}
      className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60"
    >
      {copied ? "Copied" : "Copy"}
    </button>
  );
}
