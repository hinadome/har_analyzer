"use client";

import { Suspense, useMemo } from "react";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { PageShell } from "@/components/shell/PageShell";
import { EmptyState } from "@/components/shell/EmptyState";
import { LoadingState } from "@/components/shell/LoadingState";
import { useScopedAnalyses } from "@/hooks/useScopedAnalyses";
import {
  buildWaterfall,
  DEFAULT_WATERFALL_LIMIT,
} from "@/utils/waterfall";
import {
  PageTitle,
  FilterBar,
  PhaseLegend,
  WaterfallChart,
  type WaterfallQuery,
} from "@/components/waterfall/WaterfallPanels";

function parseQuery(sp: URLSearchParams, fileCount: number): WaterfallQuery {
  let file = 0;
  const fileParam = sp.get("file");
  if (fileParam !== null) {
    const n = Number(fileParam);
    if (Number.isInteger(n) && n >= 0 && n < fileCount) file = n;
  }
  const minRaw = sp.get("minTime");
  let minMs = 0;
  if (minRaw !== null && minRaw !== "") {
    const n = Number(minRaw);
    if (Number.isFinite(n) && n >= 0) minMs = Math.round(n);
  }
  const limitRaw = sp.get("limit");
  let limit = DEFAULT_WATERFALL_LIMIT;
  if (limitRaw !== null) {
    const n = Number(limitRaw);
    if (Number.isInteger(n) && n > 0) limit = n;
  }
  return {
    file,
    minMs,
    url: sp.get("url") ?? "",
    limit,
  };
}

function buildQueryString(
  patch: Partial<WaterfallQuery>,
  base: URLSearchParams,
  fileCount: number,
) {
  const next = new URLSearchParams(base.toString());
  if (patch.file !== undefined) {
    if (patch.file === 0 && fileCount <= 1) next.delete("file");
    else next.set("file", String(patch.file));
  }
  if (patch.minMs !== undefined) {
    if (patch.minMs <= 0) next.delete("minTime");
    else next.set("minTime", String(patch.minMs));
  }
  if (patch.url !== undefined) {
    if (patch.url === "") next.delete("url");
    else next.set("url", patch.url);
  }
  if (patch.limit !== undefined) {
    if (patch.limit === DEFAULT_WATERFALL_LIMIT) next.delete("limit");
    else next.set("limit", String(patch.limit));
  }
  return next.toString();
}

export default function WaterfallPage() {
  return (
    <Suspense fallback={<LoadingState fullScreen message="Loading…" />}>
      <WaterfallPageContent />
    </Suspense>
  );
}

function WaterfallPageContent() {
  const { analyses, isLoading, domainFilterActive } = useScopedAnalyses();
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const q = parseQuery(new URLSearchParams(sp.toString()), analyses.length);

  const setQuery = (patch: Partial<WaterfallQuery>) => {
    const qs = buildQueryString(
      patch,
      new URLSearchParams(sp.toString()),
      analyses.length,
    );
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  const analysis = analyses[q.file] ?? null;

  const model = useMemo(() => {
    if (!analysis) return null;
    return buildWaterfall(analysis, q.file, {
      minMs: q.minMs,
      urlContains: q.url,
      limit: q.limit,
    });
  }, [analysis, q.file, q.minMs, q.url, q.limit]);

  if (isLoading) {
    return <LoadingState fullScreen message="Loading…" />;
  }

  if (analyses.length === 0 || !analysis || !model) {
    return (
      <PageShell back={{ href: "/", label: "Home" }} crumb="Waterfall">
        <EmptyState title="No HAR files loaded." />
      </PageShell>
    );
  }

  return (
    <PageShell
      back={{ href: "/", label: "Home" }}
      crumb="Waterfall"
      mainClassName="space-y-6"
    >
      <PageTitle model={model} />
      <FilterBar analyses={analyses} query={q} setQuery={setQuery} />
      <PhaseLegend />
      <WaterfallChart model={model} showHost={!domainFilterActive} />
    </PageShell>
  );
}
