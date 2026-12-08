/** Global domain (request URL host) filter — persisted like privacy prefs. */

export const DOMAIN_FILTER_KEY = "har_domain_filter";

/** Empty string = All domains. */
export function getDomainFilter(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage?.getItem(DOMAIN_FILTER_KEY) ?? "";
  } catch {
    return "";
  }
}

export function setDomainFilter(host: string): void {
  try {
    if (!host) {
      window.localStorage?.removeItem(DOMAIN_FILTER_KEY);
    } else {
      window.localStorage?.setItem(DOMAIN_FILTER_KEY, host);
    }
  } catch {
    /* private mode */
  }
}
