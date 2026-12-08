"use client";

import { useHarStore } from "@/hooks/useHarStore";
import { useDomainFilter } from "@/hooks/useDomainFilter";
import { listHosts } from "@/utils/hostname";
import { useMemo } from "react";

/**
 * Global domain filter control for the sticky header.
 * Hidden when fewer than 2 hosts are present in loaded HARs.
 */
export function DomainFilterSelect() {
  const { analyses, isLoading } = useHarStore();
  const { host, setHost } = useDomainFilter();

  const hosts = useMemo(() => listHosts(analyses), [analyses]);

  // Selected host missing after clear/re-upload → show as All in the control.
  const value =
    host && hosts.some((h) => h.host === host) ? host : "";

  if (isLoading || analyses.length === 0 || hosts.length < 2) {
    return null;
  }

  return (
    <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 min-w-0">
      <span className="uppercase tracking-wider shrink-0 hidden sm:inline">
        Domain
      </span>
      <select
        value={value}
        onChange={(e) => setHost(e.target.value)}
        title="Focus tools on one request URL host across all loaded HARs"
        className="max-w-[200px] sm:max-w-[260px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-500 truncate"
        aria-label="Filter by domain"
      >
        <option value="">All domains ({hosts.reduce((s, h) => s + h.count, 0)})</option>
        {hosts.map((h) => (
          <option key={h.host} value={h.host}>
            {h.host} ({h.count})
          </option>
        ))}
      </select>
    </label>
  );
}
