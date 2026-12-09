"use client";

import { Suspense, useMemo } from "react";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { PageShell } from "@/components/shell/PageShell";
import { EmptyState } from "@/components/shell/EmptyState";
import { LoadingState } from "@/components/shell/LoadingState";
import { useScopedAnalyses } from "@/hooks/useScopedAnalyses";
import {
  analyzeSlowStore,
  filterByBottleneck,
  flattenSlowEntries,
  DEFAULT_SLOW_MS,
  type BottleneckKind,
} from "@/utils/slowRequests";
import {
  PageTitle,
  FilterBar,
  KpiSummary,
  SlowTable,
} from "@/components/slow/SlowPanels";
import type { FileScope, SlowQuery } from "@/components/slow/types";
import { parseExpandParam } from "@/utils/queryParams";

function parseQuery(sp: URLSearchParams, fileCount: number): SlowQuery {
  const fileParam = sp.get("file") ?? "all";
  let file: FileScope = "all";
  if (fileParam !== "all") {
    const n = Number(fileParam);
    if (Number.isInteger(n) && n >= 0 && n < fileCount) file = n;
  }
  const minRaw = sp.get("minTime");
  let minMs = DEFAULT_SLOW_MS;
  if (minRaw !== null && minRaw !== "") {
    const n = Number(minRaw);
    if (Number.isFinite(n) && n >= 0) minMs = Math.round(n);
  }
  const bn = sp.get("bn") ?? "all";
  const bottleneck: BottleneckKind | "all" =
    bn === "ttfb" ||
    bn === "receive" ||
    bn === "connect" ||
    bn === "dns" ||
    bn === "ssl" ||
    bn === "send" ||
    bn === "mixed" ||
    bn === "unknown"
      ? bn
      : "all";
  return {
    file,
    minMs,
    bottleneck,
    expand: parseExpandParam(sp.get("expand")),
  };
}

function buildQueryString(patch: Partial<SlowQuery>, base: URLSearchParams) {
  const next = new URLSearchParams(base.toString());
  if (patch.file !== undefined) {
    if (patch.file === "all") next.delete("file");
    else next.set("file", String(patch.file));
  }
  if (patch.minMs !== undefined) {
    if (patch.minMs === DEFAULT_SLOW_MS) next.delete("minTime");
    else next.set("minTime", String(patch.minMs));
  }
  if (patch.bottleneck !== undefined) {
    if (patch.bottleneck === "all") next.delete("bn");
    else next.set("bn", patch.bottleneck);
  }
  if (patch.expand !== undefined) {
    if (patch.expand === "") next.delete("expand");
    else next.set("expand", patch.expand);
  }
  return next.toString();
}

export default function SlowPage() {
  return (
    <Suspense fallback={<LoadingState fullScreen message="Loading…" />}>
      <SlowPageContent />
    </Suspense>
  );
}

function SlowPageContent() {
  const { analyses, isLoading, domainFilterActive } = useScopedAnalyses();
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const q = parseQuery(new URLSearchParams(sp.toString()), analyses.length);

  const setQuery = (patch: Partial<SlowQuery>) => {
    const qs = buildQueryString(patch, new URLSearchParams(sp.toString()));
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  const report = useMemo(
    () => (analyses.length > 0 ? analyzeSlowStore(analyses, q.minMs) : null),
    [analyses, q.minMs],
  );

  const rows = useMemo(() => {
    if (!report) return [];
    const flat = flattenSlowEntries(report, q.file);
    return filterByBottleneck(flat, q.bottleneck);
  }, [report, q.file, q.bottleneck]);

  if (isLoading) {
    return <LoadingState fullScreen message="Loading…" />;
  }

  if (analyses.length === 0 || !report) {
    return (
      <PageShell back={{ href: "/", label: "Home" }} crumb="Slow responses">
        <EmptyState title="No HAR files loaded." />
      </PageShell>
    );
  }

  return (
    <PageShell
      back={{ href: "/", label: "Home" }}
      crumb="Slow responses"
      mainClassName="space-y-6"
    >
      <PageTitle minMs={report.minMs} slowCount={report.slowCount} />
      <FilterBar
        analyses={analyses}
        query={q}
        setQuery={setQuery}
        report={report}
      />
      <KpiSummary report={report} visibleCount={rows.length} />
      <SlowTable
        rows={rows}
        analyses={analyses}
        query={q}
        setQuery={setQuery}
        showHost={!domainFilterActive}
      />
    </PageShell>
  );
}
