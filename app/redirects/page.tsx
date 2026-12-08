"use client";

import { Suspense, useMemo } from "react";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { PageShell } from "@/components/shell/PageShell";
import { EmptyState } from "@/components/shell/EmptyState";
import { LoadingState } from "@/components/shell/LoadingState";
import { useScopedAnalyses } from "@/hooks/useScopedAnalyses";
import { analyzeStoreRedirects } from "@/utils/redirectAnalysis";
import { parseExpandParam } from "@/utils/queryParams";
import type { FileScope, RedirectsQuery } from "@/components/redirects/types";
import {
  PageTitle,
  ScopeBar,
  KpiSummary,
  ChainsTable,
} from "@/components/redirects/RedirectPanels";

function parseQuery(sp: URLSearchParams, fileCount: number): RedirectsQuery {
  const fileParam = sp.get("file") ?? "all";
  let file: FileScope = "all";
  if (fileParam !== "all") {
    const n = Number(fileParam);
    if (Number.isInteger(n) && n >= 0 && n < fileCount) file = n;
  }
  return {
    file,
    brokenOnly: sp.get("broken") === "1",
    expand: parseExpandParam(sp.get("expand")),
  };
}

function buildQueryString(
  patch: Partial<RedirectsQuery>,
  base: URLSearchParams,
) {
  const next = new URLSearchParams(base.toString());
  if (patch.file !== undefined) {
    if (patch.file === "all") next.delete("file");
    else next.set("file", String(patch.file));
  }
  if (patch.brokenOnly !== undefined) {
    if (patch.brokenOnly) next.set("broken", "1");
    else next.delete("broken");
  }
  if (patch.expand !== undefined) {
    if (patch.expand === "") next.delete("expand");
    else next.set("expand", patch.expand);
  }
  return next.toString();
}

export default function RedirectsPage() {
  return (
    <Suspense fallback={<LoadingState fullScreen message="Loading…" />}>
      <RedirectsPageContent />
    </Suspense>
  );
}

function RedirectsPageContent() {
  const { analyses, isLoading } = useScopedAnalyses();
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const q = parseQuery(new URLSearchParams(sp.toString()), analyses.length);

  const setQuery = (patch: Partial<RedirectsQuery>) => {
    const qs = buildQueryString(patch, new URLSearchParams(sp.toString()));
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  const report = useMemo(
    () => (analyses.length > 0 ? analyzeStoreRedirects(analyses) : null),
    [analyses],
  );

  if (isLoading) {
    return <LoadingState fullScreen message="Loading…" />;
  }

  if (analyses.length === 0 || !report) {
    return (
      <PageShell back={{ href: "/", label: "Home" }} crumb="Redirects">
        <EmptyState title="No HAR files loaded." />
      </PageShell>
    );
  }

  const scopedFiles =
    q.file === "all" ? report.files : [report.files[q.file]].filter(Boolean);

  const visibleCount = scopedFiles.reduce((n, f) => {
    const chains = q.brokenOnly
      ? f.chains.filter((c) => c.broken)
      : f.chains;
    return n + chains.length;
  }, 0);

  return (
    <PageShell
      back={{ href: "/", label: "Home" }}
      crumb="Redirects"
      mainClassName="space-y-6"
    >
      <PageTitle
        fileCount={analyses.length}
        report={report}
        visibleCount={visibleCount}
        scope={q.file}
      />
      <ScopeBar
        analyses={analyses}
        report={report}
        query={q}
        setQuery={setQuery}
      />
      <KpiSummary files={scopedFiles} />
      <ChainsTable
        files={scopedFiles}
        analyses={analyses}
        query={q}
        setQuery={setQuery}
      />
    </PageShell>
  );
}
