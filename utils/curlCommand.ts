import type { EntryRecord } from "@/types/har";

/**
 * Headers that curl derives automatically from the URL or its own defaults.
 * Emitting them produces redundant / conflicting values so we skip them.
 */
const SKIP_HEADERS = new Set([
  "host",
  "content-length",
  "transfer-encoding",
  "connection",
]);

/** Methods that typically carry a request body. */
const BODY_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Shell-escape a string for use inside a single-quoted argument.
 * In POSIX sh, a single-quote cannot appear inside single-quotes; we end the
 * quote, emit a backslash-escaped single-quote, then reopen: `'\''`.
 */
function shellSingleQuote(s: string): string {
  return "'" + s.replace(/'/g, "'\\''") + "'";
}

/**
 * Build a reproducible `curl` command from an `EntryRecord`.
 *
 * Format (POSIX multi-line with `\` continuation):
 * ```
 * curl -X POST \
 *   --compressed \
 *   -H 'Authorization: Bearer token' \
 *   -H 'Content-Type: application/json' \
 *   'https://api.example.com/v1/users'
 * ```
 *
 * Rules:
 * - `-X GET` is omitted (curl default); all other methods are explicit.
 * - `Host`, `Content-Length`, `Transfer-Encoding`, `Connection` are skipped.
 * - `--compressed` is added when the request carried `Accept-Encoding`.
 * - The URL is single-quoted so `&` in query strings is safe in a shell.
 * - When the method suggests a body (POST/PUT/PATCH/DELETE) a `# NOTE`
 *   comment is appended because `EntryRecord` does not store `postData`.
 */
export function buildCurlCommand(entry: EntryRecord): string {
  const method = (entry.method ?? "GET").toUpperCase();
  const lines: string[] = [];

  lines.push(method === "GET" ? "curl" : `curl -X ${method}`);

  const hasAcceptEncoding = entry.requestHeaders.some(
    (h) => h.name.toLowerCase() === "accept-encoding",
  );
  if (hasAcceptEncoding) {
    lines.push("  --compressed");
  }

  for (const h of entry.requestHeaders) {
    if (SKIP_HEADERS.has(h.name.toLowerCase())) continue;
    lines.push(`  -H ${shellSingleQuote(`${h.name}: ${h.value}`)}`);
  }

  lines.push(`  ${shellSingleQuote(entry.url)}`);

  const command = lines.join(" \\\n");

  const note =
    BODY_METHODS.has(method)
      ? "\n\n# NOTE: request body not captured in this HAR — add --data or --data-binary as needed"
      : "";

  return command + note;
}
