"use client";

import { useCallback, useEffect, useState } from "react";
import { getDomainFilter, setDomainFilter as persistDomainFilter } from "@/utils/domainFilter";

// Module-level cache + pub-sub so every page shares the same selection.
let memHost: string | null = null;
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((fn) => fn());
}

function readHost(): string {
  if (memHost !== null) return memHost;
  memHost = getDomainFilter();
  return memHost;
}

/**
 * Global domain filter (request URL host via hostOf).
 * Empty string = All domains. Persisted in localStorage.
 */
export function useDomainFilter() {
  const [host, setHostState] = useState<string>(readHost);

  useEffect(() => {
    const sync = () => setHostState(readHost());
    listeners.add(sync);
    // Re-read once on mount in case LS was written before hydration.
    sync();
    return () => {
      listeners.delete(sync);
    };
  }, []);

  const setHost = useCallback((next: string) => {
    memHost = next;
    persistDomainFilter(next);
    notify();
  }, []);

  return { host, setHost };
}

/** Test/helper: reset in-memory cache (does not clear localStorage). */
export function resetDomainFilterCache() {
  memHost = null;
  notify();
}
