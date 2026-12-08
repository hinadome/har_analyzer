"use client";

import { useMemo } from "react";
import { useHarStore } from "@/hooks/useHarStore";
import { useDomainFilter } from "@/hooks/useDomainFilter";
import {
  filterAnalysesByHost,
  listHosts,
  type HostCount,
} from "@/utils/hostname";
import type { HarAnalysis, HarStore } from "@/types/har";

export interface ScopedAnalysesResult {
  /** Full store (unfiltered) — use for upload/remove/clear and deep entry links. */
  store: HarStore | null;
  /** Unfiltered analyses from the store. */
  unfilteredAnalyses: HarAnalysis[];
  /**
   * Analyses with entries narrowed to the selected domain.
   * File slots stay stable (empty files kept) so `fileIndex` deep links work.
   */
  analyses: HarAnalysis[];
  isLoading: boolean;
  /** Selected host, or "" for all domains. */
  domain: string;
  setDomain: (host: string) => void;
  /** Host union from unfiltered data. */
  hosts: HostCount[];
  /** True when a domain is selected and ≥2 hosts exist in the data. */
  domainFilterActive: boolean;
}

/**
 * HAR store + global domain filter.
 * Prefer this over raw `useHarStore()` in analysis UIs so tools stay in sync.
 */
export function useScopedAnalyses(): ScopedAnalysesResult {
  const { store, analyses: unfilteredAnalyses, isLoading } = useHarStore();
  const { host: domain, setHost: setDomain } = useDomainFilter();

  const hosts = useMemo(
    () => listHosts(unfilteredAnalyses),
    [unfilteredAnalyses],
  );

  // If the selected host is no longer present (cleared / re-uploaded), treat as All.
  const effectiveDomain = useMemo(() => {
    if (!domain) return "";
    if (hosts.length === 0) return domain;
    return hosts.some((h) => h.host === domain) ? domain : "";
  }, [domain, hosts]);

  const analyses = useMemo(
    () => filterAnalysesByHost(unfilteredAnalyses, effectiveDomain),
    [unfilteredAnalyses, effectiveDomain],
  );

  return {
    store,
    unfilteredAnalyses,
    analyses,
    isLoading,
    domain: effectiveDomain,
    setDomain,
    hosts,
    domainFilterActive: effectiveDomain !== "",
  };
}
