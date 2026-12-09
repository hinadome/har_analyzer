"use client";

import { Suspense, useMemo } from "react";
import Link from "next/link";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { PageShell } from "@/components/shell/PageShell";
import { EmptyState } from "@/components/shell/EmptyState";
import { LoadingState } from "@/components/shell/LoadingState";
import { useScopedAnalyses } from "@/hooks/useScopedAnalyses";
import type { PerfQuery } from "@/components/performance/types";
import type { HistogramScale } from "@/utils/perfStats";
import {
  analyzeSlowStore,
  flattenSlowEntries,
  DEFAULT_SLOW_MS,
} from "@/utils/slowRequests";
import { SlowPreviewTable } from "@/components/slow/SlowPanels";
import { formatTime } from "@/utils/harParser";
import {
  PageTitle,
  LegendBar,
  KpiMatrix,
  TimingPhaseComparison,
  Histogram,
  ContentTypePerf,
  DomainPerf,
  CombinedTopN,
} from "@/components/performance/PerfPanels";

function parseQuery(sp: URLSearchParams): PerfQuery {
  const scale: HistogramScale = sp.get("scale") === "linear" ? "linear" : "log";
  return { scale };
}

export default function PerformancePage() {
  return (
    <Suspense fallback={<LoadingState fullScreen message="Loading…" />}>
      <PerformancePageContent />
    </Suspense>
  );
}

function PerformancePageContent() {
  const { analyses, isLoading, domainFilterActive } = useScopedAnalyses();
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const q = parseQuery(new URLSearchParams(sp.toString()));

  const setQuery = (patch: Partial<PerfQuery>) => {
    const next = new URLSearchParams(sp.toString());
    const merged = { ...q, ...patch };
    next.set("scale", merged.scale);
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };

  // Hooks must run before any early return — reload starts with isLoading=true.
  const slowReport = useMemo(
    () => analyzeSlowStore(analyses, DEFAULT_SLOW_MS),
    [analyses],
  );
  const slowRows = useMemo(
    () => flattenSlowEntries(slowReport),
    [slowReport],
  );

  if (isLoading) {
    return <LoadingState fullScreen message="Loading…" />;
  }

  if (analyses.length === 0) {
    return (
      <PageShell back={{ href: "/", label: "Home" }} crumb="Performance">
        <EmptyState title="No HAR files loaded." />
      </PageShell>
    );
  }

  return (
    <PageShell
      back={{ href: "/", label: "Home" }}
      crumb="Performance"
      mainClassName="space-y-10"
    >
      <PageTitle fileCount={analyses.length} />
      <LegendBar analyses={analyses} />
      <KpiMatrix analyses={analyses} />
      <TimingPhaseComparison analyses={analyses} />
      <Histogram analyses={analyses} query={q} setQuery={setQuery} />
      <DomainPerf analyses={analyses} />
      <ContentTypePerf analyses={analyses} />
      <section>
        <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
          <h3 className="text-base font-semibold text-slate-800 dark:text-slate-200">
            Slow responses{" "}
            <span className="text-sm font-normal text-slate-600 dark:text-slate-500">
              &gt;{formatTime(DEFAULT_SLOW_MS)} · {slowReport.slowCount}{" "}
              found
            </span>
          </h3>
          <div className="flex items-center gap-3 text-xs">
            <Link
              href="/waterfall"
              className="text-blue-600 dark:text-blue-400 hover:underline font-medium"
            >
              Waterfall →
            </Link>
            <Link
              href={`/slow?minTime=${DEFAULT_SLOW_MS}`}
              className="text-blue-600 dark:text-blue-400 hover:underline font-medium"
            >
              Full slow list →
            </Link>
          </div>
        </div>
        <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
          <SlowPreviewTable
            rows={slowRows}
            analyses={analyses}
            minMs={DEFAULT_SLOW_MS}
            showHost={!domainFilterActive}
          />
        </div>
      </section>
      <CombinedTopN analyses={analyses} />
    </PageShell>
  );
}
