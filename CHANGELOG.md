# Changelog

## [Unreleased]

### Added

- **Per Domain Performance** (`/performance`) — table above Per Content-Type: sticky Domain column (`hostOf`), per-file Count · Bytes · Avg · P95. Analyzer `computeDomainPerf` in `utils/perfStats.ts`. Hidden when fewer than 2 hosts remain (e.g. after global domain filter). Smoke notes in `DEPLOYMENT.md` / `sample-hars/README.md`; `deploy-vm.sh` feature hint.
- **Global domain filter** — sticky header **Domain** select focuses every analysis tool on one request URL host when loaded HARs span ≥2 hosts.
  - Identity: `hostOf(url)` = `URL.host` (includes port). Helpers in `utils/hostname.ts`: `listHosts`, `entryMatchesHost`, `filterAnalysesByHost`, `recomputeAnalysisAggregates`.
  - Persistence: `localStorage` key `har_domain_filter` (`utils/domainFilter.ts`); empty = All domains. Synced across routes via `hooks/useDomainFilter.ts` (mem cache + pub-sub).
  - Application: `hooks/useScopedAnalyses.ts` supplies filtered `analyses` to tool pages while keeping every file slot (stable `fileIndex`) even when a file has **zero** matches for the selected host — aggregates are recomputed from remaining entries. Upload / remove / clear and `/entry/[file]/[index]` use the unfiltered store.
  - UI: `components/shell/DomainFilterSelect.tsx` in `AppHeader` (hidden when &lt;2 hosts). Home file chips show scoped request counts when a domain is selected.
- **Slow responses (`/slow`)** — cohort of requests with `entry.time > minMs` (default **3000**).
  - Pure analyzer `utils/slowRequests.ts`: `analyzeSlowStore`, `classifyBottleneck` (phase ≥50% of DNS→Receive sum → TTFB / Receive / Connect / DNS / SSL / Send; else Mixed / Unknown), `flattenSlowEntries`, `filterByBottleneck`, `countSlowEntries`.
  - Page UI (`components/slow/SlowPanels.tsx`): configurable threshold, file scope, bottleneck filter, KPIs, paginated table with bottleneck chips; deep links to entry detail, content search (`?minTime=`), and waterfall.
  - Discovery: home insight chip + Tools badge; `/performance` preview table (top 15 + View all); per-file page **Slow only (&gt;3s)** checkbox and Slow / Waterfall links.
- **Request waterfall (`/waterfall`)** — single-file wall-clock timeline.
  - `utils/waterfall.ts` `buildWaterfall`: rows ordered by `startedDateTime`; bar offset from earliest start; segments use `TIMING_PHASES` (DNS → Receive).
  - UI (`components/waterfall/WaterfallPanels.tsx`): file select, min time, URL contains, row limit (default 200); phase legend; empty state when a file has no matches (e.g. under domain filter).
  - Multi-file **merged** waterfall remains out of scope.
- **Content search latency filter** — `/content-search` gains **Min time (ms)** (`?minTime=`) plus a **&gt;3s** shortcut; candidates are pre-filtered before body load. Results table adds a **Time** column (amber when &gt;3s). Summary line notes the active time filter.
- **Redirect chain analysis** — reconstructs HTTP 3xx → follow-up request flows so you can see how URL, method, headers, and cookies change across hops.
  - Pure analyzer in `utils/redirectAnalysis.ts` (`analyzeStoreRedirects`, `analyzeFileRedirects`, `findChainForEntry`, `resolveRedirectTarget`). Links hops by resolving `response.redirectURL` or the `Location` header (relative → absolute against the request URL), matching the closest unused same-file follow-up within a 10 s window window (method need not match — POST→GET on 302/303 is allowed and flagged). Status **304** is excluded. Chains cap at 20 hops; a last hop that is still 3xx is marked **broken**.
  - `EntryRecord.redirectURL` persisted from HAR `response.redirectURL` in `analyzeHar` (Location header remains the fallback when empty).
  - Hop-to-hop Δ reuses `computeHeaderDiff` (request/response headers and cookies: equal / changed / added / removed).
  - **Entry detail card** (`RedirectChainCard` on `/entry/[file]/[index]`) — appears under Summary when the entry belongs to a chain; timeline of hops with Location targets, expandable Δ panels via `HeaderDiffView`, and **View in Redirects →** deep link.
  - **Redirects hub** (`/redirects`) — KPI cards (chains · redirect hops · broken · longest), file scope + **Broken chains only** filter, paginated chains table (start/final URL, status badges, hop count, time). Expand a row for the shared `RedirectChainPanel` timeline. URL state: `?file=all|<index>&broken=0|1&expand=<fileIndex>:<rootIndex>` (`?expand=` capped at 512 chars).
  - Home **Tools → Redirects** badge = broken count when any, else chain count (or **clear**).
  - Fixture: `sample-hars/fixture-redirects.har` (regenerate via `node scripts/generate-fixture-redirects.mjs`); coverage in `__tests__/fixtureRedirects.test.ts` and `__tests__/redirectAnalysis.test.ts`.
- **Content Search page (`/content-search`)** — free-text search over **response bodies**, the body-content counterpart to `/kv-search` (which searches headers and cookies). Fills the gap previously called out as out-of-scope for kv-search.
  - Pure search engine in `utils/contentSearch.ts` (`searchContent`, `buildSnippets`, `contentEntryId`). Reuses `compileMatcher` from `utils/kvSearch.ts`, so **contains / exact / regex** modes, the case-sensitive toggle, and the regex CPU budget (50 ms / 1000 matches per body, surfaced as a timeout error instead of freezing the tab) are shared. The engine runs over `{ entry, body }` records and returns per-entry match counts plus display **snippets** (a context window around each match; overlapping windows are merged, snippet count capped per entry). `ContentSearchSummary` tracks hits, total matches, files touched, bodies searched, and entries without a captured body.
  - **On-demand body loading** — response bodies live under cold IndexedDB keys (store v2), so `app/content-search/page.tsx` only loads bodies for entries that pass the optional `URL contains` pre-filter **and** have a captured body (`hasResponseBody`). Bodies are fetched via `loadEntryBodyAsync` once a search needle is present and cached by `bodyId` across searches (no re-fetch). A "Loading bodies…" indicator shows while fetching.
  - `/content-search` page wires the engine into a URL-driven UI mirroring kv-search: a **Body contains** needle + optional **URL contains** pre-filter (both debounced 200 ms), Mode `<select>` (contains / exact / regex), case-sensitive checkbox, and File scope `<select>` (shown when ≥ 2 files loaded). Paginated results table (50 rows per page) with File · Method · Status · URL · Matches · Timestamp (UTC) columns. Click-to-expand reveals highlighted match snippets with `… ` ellipsis cues and a byte-length note; `?expand=` deep-links and scrolls a row into view. Empty / no-match / regex-error / privacy-redacted fallback states.
  - **Decode base64 toggle** — a `Decode base64` checkbox searches the **decoded UTF-8** of bodies that are base64-encoded text (per-body: bodies that aren't base64 are searched as-is, so turning it on never drops plain-text matches). Decoding happens in the page before the search, so match counts and highlighted snippets reflect the decoded content; the summary reports how many bodies were base64-decoded. Reuses `decodeBase64ToText` from `utils/base64.ts`.
  - URL state: `?text=&url=&mode=contains|exact|regex&cs=0|1&decode=0|1&minTime=<ms>&file=all|<index>&expand=<harFileIndex>:<indexInFile>` — defaults normalised out, `?expand=` capped at 512 chars via `parseExpandParam`. (`minTime` added with the Slow responses work.)
- **Discovery link** — **Search content** pill added to the home **Tools** row (`app/page.tsx`). Visible whenever ≥ 1 file is loaded (a tool, not a problem detector — no count badge).
- **Base64 decode toggle for response bodies** — when a **non-binary** body is itself base64-encoded text, a **Decode base64** toggle lets you view/diff the decoded UTF-8 instead of the opaque base64 string.
  - New `utils/base64.ts`: `looksLikeBase64(text)` (conservative detection — whitespace-stripped, length ≥ 16 and a multiple of 4, strict `A–Z a–z 0–9 + /` alphabet with trailing-only `=` padding, and must decode to valid UTF-8 text) and `decodeBase64ToText(text)` (`atob`/`TextDecoder` with a Node `Buffer` fallback for tests; returns `null` for invalid input, non-UTF-8/binary payloads, or control-char-heavy output). The decode check rejects the common false positives (plain JSON, prose, hex, JWT-ish tokens, binary blobs).
  - **Single-entry detail** (`/entry/[file]/[index]`) Content card: toggle appears only when the body is non-binary and `looksLikeBase64`; flips the `<pre>`, the char-count line ("· decoded"), and the copy button between raw base64 and decoded text. Truncation (`Show full`) applies to whichever form is shown.
  - **Entry diff** (`/entry-diff`) Content tab: a single **Decode base64** toggle appears only when **both** sides decode cleanly to text (decoding one side alone would diff decoded text against raw base64). Decoding runs **before** truncation and JSON prettify, so decoded JSON is still pretty-printed and line-diffed; an italic "Diffing base64-decoded text (both sides)" hint shows while active.
  - **Content Search** (`/content-search`): a **Decode base64** checkbox searches the decoded UTF-8 of base64-encoded bodies (see the Content Search entry above), so the free-text search can match content that only exists inside base64 payloads.
- **URL lists grouped by hostname** — the **All URLs** detail view (`/details?type=url`) and the pair-diff **Only in Base** / **Only in Compare** unique-URL lists (`/performance/diff`) now render **hostname section headers** above each host's URLs so the request structure is scannable. Shared helper `utils/hostname.ts` (`hostOf`, `groupByHostname`) backs both; hosts sort alphabetically, URLs keep the view's own order within a host (All URLs: a–z; diff lists: the selected sort column). All URLs headers show `host · N URLs · M hits`; diff headers show `host · N URLs`.
- **Per-list filter on the pair-diff unique-URL tables** — **Only in Base** and **Only in Compare** each gain an independent **Filter URLs…** box (case-insensitive substring over the full URL). Filtering composes with the existing column sort and hostname grouping; the header shows `shown / total` while a filter is active and a distinct "No URLs match …" empty state.
- **cURL Command card on entry detail** (`/entry/[file]/[index]`) — a collapsible **cURL Command** section between the Request and Response cards generates a ready-to-paste `curl` command via `utils/curlCommand.ts` (`buildCurlCommand`). Format: `-X METHOD` (omitted for GET), `--compressed` when `Accept-Encoding` was present, one `-H 'Name: Value'` per request header (POSIX single-quoted; values with `'` are escaped as `'\''`), and the single-quoted URL. `Host`, `Content-Length`, `Transfer-Encoding`, `Connection` are skipped (curl manages them). An amber note + `# NOTE` comment is appended for POST/PUT/PATCH/DELETE because `EntryRecord` does not store `postData` (the HAR `request.postData` field). A **Copy** button copies the full command to the clipboard.

### Changed

- **Slow responses URL cell** — `/slow` table and `/performance` Slow preview show pathname + muted `hostOf` subline on the collapsed row (relative time bar under both). Host subline is omitted when the global domain filter is active (`showHost={!domainFilterActive}`).
- **Waterfall row label** — `/waterfall` shows the same pathname + muted `hostOf` subline under each request (duration / offset line below). Host omitted when the global domain filter is active; timeline row height adjusts so the phase bar stays aligned.
- **`deploy-vm.sh`** — post-install / `--update` hints cover Domain filter, `/performance` Per Domain Performance, `/slow` and `/waterfall` (including pathname+`hostOf` on rows and unified filter styling), and content-search `minTime` (shared `print_feature_hints`). Smoke notes in `DEPLOYMENT.md` / `sample-hars/README.md`. No new server env vars; Dockerfile / Compose unchanged (client-only features).
- **Home Tools row order** — navigate → latency → search → audit: **Performance overview · Pair diff · Slow responses · Waterfall · Entry diff · Search content · Search headers/cookies · CORS · MIME mismatch · Cache validator · Anomalies · Redirects**. Slow responses shows a count badge (or **clear**); Waterfall has no badge. Pair diff still requires ≥ 2 files; CORS still requires cross-origin traffic.
- **Insight strip** — adds a **Slow responses** card when any request exceeds the default 3s threshold (links to `/slow`).
- **Tool pages use `useScopedAnalyses`** — performance, pair diff, slow, waterfall, content/kv search, CORS, anomalies, MIME mismatch, cache validator, redirects, details, compare, file detail, and entry-diff selection all respect the global domain filter. Entry detail remains on raw `useHarStore` so deep links always resolve.
- **Tools label** — the response-body search pill reads **Search content** (was "Content search"), aligning with the neighbouring **Search headers/cookies** verb-first phrasing. Route (`/content-search`) and page title ("Content Search") unchanged.

### Fixed

- **Slow / Waterfall filter bar layout** — selects were `text-xs` / `rounded-md` while number/text inputs were `text-sm` / `rounded-lg`, so control heights and type looked uneven. Both filter bars now share one `h-9` / `text-sm` / `rounded-lg` control style; shortcut links sit beside Min time instead of using padding hacks.
- **`/performance` crash on reload** — `useMemo` for the Slow preview ran after the `isLoading` early return, so IndexedDB hydrate changed hook count and React threw ("This page couldn’t load"). Hooks now run before any conditional return.
- **Entry diff path filter leaked host/query matches** — in the default **Search by path** mode, `urlMatchesSearch` tested the needle against the whole URL (host + path + query) and then grouped survivors by pathname, so typing `/users` could surface unrelated paths whose host (`users.example.com`) or query (`?u=/users`) contained the text. Path mode now matches the **pathname only** (`utils/contentDiff.ts`); a needle that is itself a full URL is reduced to its pathname first (via the new `isFullUrl` guard) so a pasted URL still resolves by path, while bare host/query fragments no longer leak in. **Match full URL** now governs the search as well as the selection — tick it to search the entire URL (host + path + query). `urlMatchesSearch` / `filterUrlsBySearch` gained a `matchExactUrl` argument, threaded through `useUrlPathSelection`. Also fixes the shared behavior behind the legacy `/content-diff` and `/header-diff` redirects.
- **Entry diff "Show full content" toggle vanished after one click** — on the Content tab, the truncation notice (with the **Show full content** / **Show less** button) was rendered only while the body was *currently* truncated (`wasTruncated`). Clicking expand set `showFull`, which made `truncateBody` report `wasTruncated = false`, so the whole notice unmounted — the button disappeared and there was no way to collapse back. `components/entry-diff/ContentDiffResultPanel.tsx` now renders the notice based on whether each side **can** be truncated (`fullLength > TRUNCATION_LIMIT`), independent of the expand state, so the toggle stays visible and works both ways. Pre-existing behavior (not a recent regression).
- **Entry diff Content tab froze on Show full/less for base64-decoded bodies** (reported on Safari) — `computeDiff` ran the character-level `diffWordsWithSpace` on every paired removed/added line with no length cap. A base64-decoded body is typically a single very long line (minified JSON), making the word diff roughly O(n·m) and locking the main thread; clicking **Show full** removed the 50 000-char truncation and ran it over the entire body. `computeDiff` (`utils/contentDiff.ts`) now skips the intra-line word diff when a paired line exceeds the new `INTRA_LINE_DIFF_MAX` (2 000) cap — the line keeps its removed/added classification but drops character-level spans, eliminating the freeze. Also benefits any minified/large single-line payload, not just base64. Pre-existing behavior exposed by the decode toggle.

### Tests

- Extended `__tests__/perfStats.test.ts` — `computeDomainPerf` multi-host grouping, avg/p95, port-sensitive hosts, empty input.
- Added `__tests__/slowRequests.test.ts` — threshold gating, bottleneck classification (TTFB / Receive / Mixed / Unknown), store analysis + flatten/filter/count.
- Added `__tests__/waterfall.test.ts` — wall-clock ordering/offsets, `minMs` + URL filters, row limit, empty analysis.
- Added `__tests__/domainFilter.test.ts` — `entryMatchesHost` (port-sensitive), `listHosts` union counts, `filterAnalysesByHost` keeps empty file slots and recomputes aggregates.
- Extended `__tests__/hostname.test.ts` for `listHosts`. Full suite **436** tests across **33** files; `npm run build` lists `/slow` and `/waterfall` as static routes.
- Added 16 tests in `__tests__/contentSearch.test.ts` (Vitest, node env) — `searchContent` (empty needle, contains occurrence count, case sensitivity, exact-mode whole-body equality, regex match count, invalid regex error), body handling (missing-body skip + count, empty-string body not counted as missing, URL pre-filter case-insensitivity, `filesTouched` across distinct `harFileIndex`), `buildSnippets` (no ranges, snippet-local range rebasing, overlapping-window merge, distant-match separation, snippet cap), and `contentEntryId`. Full suite 351/351 across 25 files; `npm run build` green with `/content-search` prerendered as a static route.
- Rewrote the `urlMatchesSearch` / `filterUrlsBySearch` suite in `__tests__/contentDiff.test.ts` for the corrected path-vs-full-URL semantics: path mode matches a pathname substring, is case-insensitive, and does **not** surface host-only or query-only needles; a pasted full URL reduces to its pathname; full-URL mode matches host/query/path substrings. 66/66 in that file.
- Added 16 tests in `__tests__/base64.test.ts` (Vitest, node env) — `decodeBase64ToText` (ASCII, JSON, multi-byte UTF-8, whitespace-chunked input; `null` for non-base64, non-multiple-of-4, binary, and control-char-heavy payloads) and `looksLikeBase64` (positive detection; rejects empty/short/plain-JSON/prose/binary-payload/mid-string-padding; accepts whitespace-chunked base64).
- Added 5 tests in `__tests__/hostname.test.ts` (Vitest, node env) — `hostOf` (host + port extraction, fallback for unparseable / relative URLs) and `groupByHostname` (alphabetical host order, input order preserved within a host, fallback-host bucketing, empty input).
- Added 2 tests in `__tests__/contentDiff.test.ts` for the intra-line diff cap — a paired line over `INTRA_LINE_DIFF_MAX` yields removed/added lines with **empty** `spans` and returns effectively instantly (no O(n·m) freeze); short paired lines still produce intra-line spans.
- Added 11 tests in `__tests__/curlCommand.test.ts` (Vitest, node env) — GET omits `-X`, non-GET includes `-X METHOD`, URL single-quoted, `&` in query string safe, `-H` per header, skipped headers (`Host` / `Content-Length` / `Transfer-Encoding` / `Connection`), `--compressed` present/absent, `# NOTE` on body methods, no note on GET, single-quote escaping in header values.
- Added 15 tests in `__tests__/redirectAnalysis.test.ts` (Vitest, node env) — redirect status gating (excludes 304), URL key normalization, Location / `redirectURL` resolution (relative + absolute), follow-up pairing + time window, multi-hop chain + cookie Δ, broken chain, POST→GET method change, `findChainForEntry`.
- Added 5 tests in `__tests__/fixtureRedirects.test.ts` — `fixture-redirects.har` loads with 3 chains (login multi-hop, checkout method-change, broken legacy).
- Added Redirects `PageTitle` landmark smoke in `__tests__/ui-smokes.test.tsx`.

## [0.2.0]

Major UI refresh and internal refactor. Analysis engines are unchanged; pages are thinner, storage scales better, and the home + CORS flows are clearer.

### Added

- **Shared page shell** — `AppHeader`, `PageShell`, `EmptyState`, and `LoadingState` used across all analyzer routes; per-file color chips consolidated in `components/shared/fileColors.ts`.
- **Home insight strip** (`utils/homeInsights.ts`, `components/home/InsightStrip.tsx`) — cheap rollups (requests, errors, size, files) and optional pair deltas without walking entry arrays. Primary CTA: one file → `/file/0`; two or more → `/performance/diff`. Full comparison table collapsed behind **Full metrics table**; **Tools** row links to every analyzer route.
- **IndexedDB store v2** — hot blob (`har_analyzer_data`, version 2) holds entry metadata only; response bodies persist under `har_analyzer_body:{bodyId}` and load on demand via `useEntryBody` for `/entry`, compare Content tab, and content diff. Legacy single-blob stores migrate on read (re-upload if needed).
- **Upload progress UI** — file name (and size for multi-MB files) shown in the upload zone and loading state while parsing.
- **Optional Web Worker parse** (`workers/harParse.worker.ts`, `utils/parseHar.ts`) — feature-flagged for files ≥ 5 MB (`localStorage har_parse_worker=1` or `NEXT_PUBLIC_HAR_PARSE_WORKER=1`); main-thread fallback retained.
- **`/kv-search` pagination** — results capped at 50 rows per page with prev/next controls and deep-link page jump for `?expand=`.
- **Privacy controls** — dismissible first-visit banner (`components/home/PrivacyBanner.tsx`); opt-in **Redact credentials before saving** toggle (`utils/privacy.ts`, `components/home/RedactSecretsToggle.tsx`) masks `Authorization`, `Cookie` / `Set-Cookie`, and common token query params and omits response bodies from IndexedDB on save (off by default).
- **CORS request inventory** (`CorsRequestsTable` in `components/cors/CorsPanels.tsx`) — paginated table of every cross-origin and preflight entry (type, origin, ACAO, credentialed flag, findings count) with expandable handshake panels. When the audit is clean, this table is shown **above** the empty findings panel so `/cors` is useful even with zero issues.
- **`/entry-diff`** — unified entry comparison page with **Headers | Content** tabs, status chips on each tab, shared pathname picker and entry table (content type, size, header/cookie counts, body badges). Response bodies load only when the Content tab is active. Tab choice is local React state. `hooks/useEntryDiffSelection.ts`, `utils/entryDiff.ts`, and `components/entry-diff/` hold selection, tab status, metadata bar, entry table, and content result panel.
- **Shared URL/path picker** — `components/shared/UrlPathPicker.tsx` + `hooks/useUrlPathSelection.ts` used by `/entry-diff`.
- **`/mime-mismatch`** — audits response `Content-Type` against URL pathname extension; **MIME mismatch** in Tools with count badge (or **clear**). Unknown extensions hidden by default; **Show unverified extensions** toggle. Insight strip when mismatches exist.
- **`/cache-validator`** — groups entries by pathname (query ignored) and flags paths where ETag or Last-Modified differs across entries. **Cache validator** in Tools with path-count badge (or **clear**); insight strip when drift exists. Weak ETags (`W/`) compared separately from strong — **W** (dashed violet) vs **S** (solid slate) chips in the UI. Expandable path-group table with entry list and **Entry diff →** deep link. Optional **Show paths with no cache validators** toggle.
- **`/anomalies`** — hub for pathname-level inconsistencies with four category pages (`/anomalies/status`, `/size`, `/encoding`, `/cache-policy`). Checks: mixed HTTP status on same path; response **size drift** (≥2× ratio or ≥10 KB delta among entries with `content.size` > 0); **Content-Encoding** drift or large uncompressed compressible responses (≥50 KB, no encoding); inconsistent **Cache-Control** or **Vary**. **Anomalies** in Tools with unique-path badge (or **clear**); insight strip and hub correlation strip when multiple checks hit the same path. Threshold constants in `utils/anomalies/analyze.ts`.
- **Content-Type resolution** — HAR `content.mimeType` and `Content-Type` header stored separately; effective type uses header when HAR MIME is junk (`x-unknown`, etc.). Entry summary shows both when they disagree; list tables show **from header** / **≠ HAR** chip. Content Types counts use effective type; legacy entries backfill from response headers on load.
- **Extracted route panels** — large JSX moved out of god pages into `components/compare/`, `components/content-diff/`, `components/cors/`, `components/kv-search/`, `components/performance/`, and `components/performance-diff/`.
- **`npm test`** script — runs `vitest run`.
- **Test hardening** — preservation/bug tests import real `ComparisonTableCell` and `filterEntriesBySearch`; RTL smokes for home, shell, kv-search, cors, perf-diff, content-diff, mime-mismatch, cache-validator, and anomalies landmarks; `HeaderDiffView` layout tests; `fixture-audits.har` integration in `__tests__/fixtureAudits.test.ts`. 334+ tests at time of release.
- **`sample-hars/fixture-audits.har`** — single-file fixture with intentional MIME, cache-validator, anomalies, and Content-Type triggers; `sample-hars/README.md` catalog; regenerate via `node scripts/generate-fixture-audits.mjs`.

### Changed

- **Home Tools** and **`/compare`** — single **Entry diff** link to `/entry-diff` (replaces separate Content diff / Header diff links).
- **`/content-diff`** and **`/header-diff`** — one-shot client replace to `/entry-diff` with `?section=` (server `redirect()` plus a tab-sync `router.replace` loop froze the app).
- **Home CORS chip copy** — severity-aware: red **CORS audit — N errors**, amber **CORS — N warnings**. The insight-strip CORS card is **omitted when the audit is clean** (Tools still shows **CORS · clear** when `crossOriginCount > 0`). Tools link shows error/warning badges or a **clear** label.
- **`/cors` page title** — renamed from "CORS Audit" to **CORS**; subtitle describes audit + inventory. Clean-state findings panel points users to the request inventory below (or above when promoted).
- **`FileUpload`** — accepts optional `progressMessage` while parsing.
- **`app/details/page.tsx`** — search filter extracted to `utils/entrySearch.ts` (`filterEntriesBySearch`).
- **`DEPLOYMENT.md`** — 0.2.0 deploy guide: client-only architecture, pre-deploy `npm test`, worker chunks under `.next/static/`, `NEXT_PUBLIC_HAR_PARSE_WORKER` build arg, post-deploy smoke checklist (`/entry-diff`, `/mime-mismatch`, `/cache-validator`, `/anomalies`, Content-Type resolution).
- **`deploy-vm.sh`** — runs `npm test` before build; copies static assets to `.next/standalone/.next/static/` (matches Dockerfile); post-deploy smoke hints (entry-diff, mime-mismatch, cache-validator, anomalies, Content-Type split); honours `NEXT_PUBLIC_HAR_PARSE_WORKER` at build time when exported.
- **`Dockerfile` / `docker-compose.yml`** — optional `NEXT_PUBLIC_HAR_PARSE_WORKER` build arg.
- **`spec.md`** — synced for 0.2.0: home insight strip / Tools row, IndexedDB v2, privacy + worker flags, CORS inventory, kv-search pagination, `PageShell`, pathname-first `/entry-diff`, MIME mismatch, cache validator, anomalies hub, Content-Type resolution, `sample-hars/fixture-audits.har`.
- **Entry Diff pathname selection** — default match is **pathname only** (not origin + path), so `/hello` on different hosts is one set. Query strings and fragments are ignored for grouping and entry matching; rows still **display** the full URL including query. Shared `UrlPathPicker` + `useUrlPathSelection`; banner **Selected path**; `?url=` deep links normalize via `pathKey()`. **Match full URL** remains the escape hatch (exact URL including query).

  Example: search `/hello` → selected path `/hello` → entries include both `https://diag-iron.dnslab.webtechnologists.net/hello` and `https://echo-server-eta-blue.vercel.app/hello` (and any `?query` variants of those paths).
- **Entry Diff header panel layout** — Request Headers, Response Headers, Request Cookies, and Response Cookies now use matching card shells in a **2×2 grid** (request vs response side by side on large screens). Each section has a consistent header (title + `empty` / `identical` / `N changes` badge), padded body, and fixed-column diff table; empty sections show **None** inside the card instead of unstyled text.
- **Entry Diff body badges** — entry table distinguishes **binary** (non-text MIME) from **no body** (`response.content.text` missing in the HAR, even when `content.size` > 0 — common for redirects and beacons). Hash / no-diff fallback messages match the case. Entry detail Content card uses the same distinction.
- **Entry Diff entry keys** — `entryId()` uses `{harFileIndex}::{indexInFile}` (`indexInFile` set at parse, backfilled on IndexedDB load) so duplicate URL + timestamp rows no longer trigger React duplicate-key warnings.
- **Tailwind CSS 4.3.3** — `tailwindcss` / `@tailwindcss/postcss` bumped from 4.2.2; `@tailwindcss/node` prefers `Module.registerHooks()` on Node 22.15+ / 26+, eliminating the `DEP0205 module.register() is deprecated` build warning.

### Security hardening

- **Credential redaction scope** — when **Redact credentials before saving** is enabled, `redactAnalysis()` / `saveHarStoreAsync()` now also strip response bodies from memory and **omit cold IndexedDB body blobs** on save (existing cold keys deleted on re-save). UI copy updated in `PrivacyBanner` and `RedactSecretsToggle`.
- **`?expand=` cap** — `parseExpandParam()` in `utils/queryParams.ts` ignores values over 512 characters on `/cors`, `/kv-search`, `/mime-mismatch`, `/cache-validator`, and `/anomalies/[category]`.
- **kv-search regex budget** — regex mode enforces a 50 ms per-haystack / 1000-match cap; timeout surfaces as an inline error instead of freezing the tab (`utils/kvSearch.ts`).
- **Safe external links** — `/compare` renders the captured URL as a clickable link only for `http:` / `https:` (`utils/safeUrl.ts`); `javascript:` / `data:` URLs display as plain text.

### Changed (CORS detection)

- **CORS false-positive reduction** — `Sec-Fetch-Mode` gates findings: `no-cors` / `navigate` / etc. skip ACAO checks; missing ACAO without `cors` mode is **info**, not error. **Credentialed** = Cookie only (`Authorization` alone no longer triggers credentials / wildcard-* errors). `ACAO: *` + `ACAC: true` flagged even without cookies. Preflight↔actual pairing ignores trailing slash. Handshake panel shows `Sec-Fetch-Mode` / `Sec-Fetch-Site`.

### Internal (no intentional behavior change)

- `REFACTOR_PLAN.md` — execution log for phases 0–5 (shell, page splits, home insight, store v2, worker, privacy, tests).
- Bodies stripped from hot IndexedDB blob on save; `EntryRecord` gains `hasResponseBody` and `bodyId`.

## [0.1.5]

### Added

- **HTTP Methods section in the home-page Comparison Table** — a new section between Status Codes and Content Types, with one row per distinct method (`GET`, `POST`, `OPTIONS`, …) across all loaded files. Methods are sorted in canonical order (`GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS, CONNECT, TRACE`), then any non-canonical methods alphabetically, with `(no method)` pinned to the end of the section when present. Each row label links to `/details?type=method&value={method}` (emerald text + hover underline), opening the existing entry-list view filtered to that method.
  - Engine: `HarAnalysis.methodCounts: Record<string, number>` populated by `analyzeHar` (`entry.request.method` uppercased; empty bucketed as `(no method)`) and the new `getAllMethods(analyses)` helper in `utils/harParser.ts` for cross-file union + canonical ordering.
  - `DetailType` union extends with `'method'`; `app/details/page.tsx` gains a filter branch (case-insensitive match on `entry.method`, special-case `(no method)` for missing values) and a `HTTP Method: {value}` title.
  - Old IndexedDB analyses (pre-this-change) render `—` until the user re-uploads — read sites use `a.methodCounts ?? {}` so no migration is required.

## [0.1.4]

### Added

- **Single-entry detail page (`/entry/[file]/[index]`)** — deep-dive view for one specific HAR entry, identified by two zero-based dynamic segments (`[file]` = `harFileIndex`, `[index]` = position in that file's `analysis.entries`). No query-string state.
  - Pure helpers in `utils/entryStats.ts`: `getEntryByPosition` (bounds-checked store → entry lookup), `compareEntryToFile` (ranks `time` against the file's P50/P95/P99 and `contentSize` against the median/P90 — emits `timeRank` ∈ {`faster-than-p50`, `between-p50-p95`, `slower-than-p95`, `slower-than-p99`} and `sizeRank` ∈ {`below-median`, `above-median`, `top-decile`}), `parseUrlQuery` (URL-decoded `{name,value}[]` parser), `findHeader` (case-insensitive lookup), `findIndexInFile` (back-link entry → array index), `throughputKBps`, `reusedConnection` (keep-alive heuristic — `true` when both `timings.dns` and `timings.connect` normalize to `0`, i.e. the browser's HAR `-1` "N/A" sentinel on both phases; `ssl` is intentionally excluded because TLS resumption varies independently of socket reuse).
  - Page sections in order: title block (method · status badge · URL · file/index · UTC timestamp), summary card (time · size · content type · throughput · connection-reuse hint), performance card (stacked timing bar + phase grid + `Blocked` row + context strip ranking against the file with tinted chips driven by `timeRank` / `sizeRank` + derived hints), request card (Headers / Cookies / Query string with sortable a–z header table), response card (Headers / Cookies / `Set-Cookie (raw)` preserving `Path` / `HttpOnly` / `Max-Age` / `SameSite` attributes), content card (`<pre>` body capped at 50 000 chars with `Show full` ↔ `Show truncated` toggle and a copy-to-clipboard button on the full body; binary and no-body fallbacks via `isBinaryEntry`).
  - Fallback matrix: loading state from `useHarStore`; "No HAR loaded" when the store is empty; "Entry not found" when segments are non-numeric / out of range; context strip hidden when the file has fewer than two entries.
- **Shared timing-phase color/label module** — `components/timingPhases.ts` centralises the `TIMING_PHASES` constant (DNS · Connect · SSL · Send · TTFB · Receive with their Tailwind bar / dot / text utilities). `/compare`, `/performance`, `/performance/diff`, `/file/[index]`, and the new `/entry/[file]/[index]` now consume this single source instead of carrying three slightly-drifted copies.
- **Discovery links** for the new entry page:
  - `app/file/[index]/page.tsx` — the main paginated entry-list URL cell is now a `<Link>` to `/entry/{harFileIndex}/{indexInFile}` (the top-10 slowest/largest summary tables keep their cross-file `/compare?url=…` link). `indexInFile` resolved via an in-component `Map<EntryRecord, number>`.
  - `app/compare/page.tsx` — every expanded per-entry header row in `PerFileRow` carries a `Detail →` link to `/entry/{harFileIndex}/{indexInFile}` with `stopPropagation` so it doesn't toggle the expand panel.
  - `app/cors/page.tsx` — three new outbound deep links to `/entry/{fileIndex}/{entryIndex}`, all resolving via `CorsEntry.fileIndex` + `CorsEntry.entryIndex` already carried on the audit data: (1) the issues table URL cell in `IssueRowView` wraps in a `<Link>` (with `stopPropagation` so it doesn't toggle the row's expand), (2) `HandshakePanel` renders an **Open entry detail →** affordance in a right-aligned strip above the request / response grid, and (3) `PairRowLine` accepts an optional `href` prop and renders the URL cell as a `<Link>` when provided — `PairCard` passes the entry route for the OPTIONS row always and for the Actual row only when `pair.actual !== null`.
- **Tests** — 23 new specs in `__tests__/entryStats.test.ts` covering all seven helpers (bounds checks, percentile-rank thresholds at P50/P95/P99 and median/P90, URL query parsing including empty/repeated/malformed inputs, header lookup case-insensitivity, throughput edge cases, and the keep-alive heuristic).

### Changed

- `/kv-search` expanded panel — the full URL anchor now deep-links to `/entry/<harFileIndex>/<indexInFile>` (was `/header-diff?url=<encoded>`) so the "drill deeper" hop lands on the specific matching entry rather than every entry sharing the URL. `indexInFile` is threaded from `ResultsTable` (already computed alongside `kvEntryId`) through `ResultRow` → `ExpandedPanel` as a new prop. The compact-row URL cell's `/compare?url=…` link is unchanged.

## [0.1.3]

### Added

- **Header & Cookie Search page (`/kv-search`)** — new triage page for finding specific headers or cookies across every loaded HAR file:
  - Pure search engine in `utils/kvSearch.ts` (`compileMatcher`, `searchEntries`, plus `parseScopeParam` / `serializeScopeParam` / `kvEntryId` URL helpers) supporting three match modes (`contains`, `exact`, `regex`) with optional case sensitivity. Invalid regex patterns are surfaced as inline warnings via a discriminated `KvSearchError` instead of throwing.
  - **Same-pair AND** semantics: when both `name` and `value` are supplied, both needles must match the same header/cookie entry (not just somewhere in the same HTTP request). Empty input on either side is treated as a wildcard for that side.
  - Per-needle highlight ranges (`MatchRange[]`) returned from the matcher, used by the expanded panel to wrap matched substrings in `<mark>`.
  - `/kv-search` page wires the engine into a URL-driven UI: `Name` + `Value` inputs and a full-width `URL contains` pre-filter (all three debounced 150 ms), four `aria-pressed` scope chips (req header / res header / req cookie / res cookie, color-coded blue / indigo / amber / pink), Mode `<select>`, case-sensitive checkbox, File scope `<select>` (shown when ≥ 2 files loaded). Empty / no-match / regex-error fallback states.
  - Results table: one row per matching entry with file color, method, status, URL, match count, and time. Click-to-expand reveals a per-pair list with the matching name / value spans highlighted and a colored location chip.
  - **URL pre-filter** — optional `?url=` needle that narrows entries to those whose URL contains the substring (always case-insensitive, independent from `mode` / `cs`). Composes as AND with `name` / `value`; never produces results on its own when both name and value are empty. The summary line surfaces the active URL needle.
  - URL state: `?name=&value=&url=&scope=rh,sh,rc,sc&mode=contains|exact|regex&cs=0|1&file=all|<index>&expand=<harFileIndex>:<indexInFile>` — defaults are normalised out (e.g. all-four-scope chips collapse to no `scope` param). `?expand=` deep-links to a specific row and scrolls it into view on load.
- **Discovery links** for the new search page:
  - Home page (`app/page.tsx`) — **Search Headers/Cookies** pill added to the Comparison Summary button group; visible whenever ≥ 1 file is loaded.
  - Per-file page (`app/file/[index]/page.tsx`) — **Search Headers/Cookies →** link added next to the file index, deep-linking to `/kv-search?file={index}`.
  - `/cors` handshake panel (`app/cors/page.tsx`) — every CORS header name in the Request / Response cards is now a link to `/kv-search?name=<header>&scope=rh|sh&file=<index>` so audit findings can be jumped into the search page pre-scoped to the relevant file and side.
  - `/kv-search` row-level deep link — the URL column in the results table is a blue link to `/compare?url=<entry.url>` (the per-URL summary page), so a kv-search hit can be opened in the broader per-URL view in one click. The row click still toggles the expanded panel; the link uses `stopPropagation` to navigate cleanly.
  - `/kv-search` expanded-panel deep link — the full URL line inside the expanded panel is a blue link to `/header-diff?url=<entry.url>`, taking the user straight into a side-by-side header diff for that URL once they've drilled into a specific hit.

### Changed

- `/kv-search` results table — the **Time** column (request duration in ms via `formatTime(entry.time)`) is replaced by **Timestamp (UTC)**, formatted exactly the way `/header-diff`'s entry list renders it: `new Date(entry.startedDateTime).toLocaleString('en-US', { timeZone: 'UTC' }) + ' UTC'`, with `—` when the field is missing. Column count and layout otherwise unchanged.

### Tests

- Added 35 tests in `__tests__/kvSearch.test.ts` — `compileMatcher` (6), scope mask + AND-within-pair (8), case sensitivity (4), exact / regex / invalid-regex modes (4), summary (1), scope-param URL helpers (6), basic semantics (1), URL pre-filter (5: substring narrowing, case-insensitive regardless of `cs`, URL-only returns empty without name/value, empty URL = wildcard, composition with scope / case / name matcher). All suites green; `npx tsc --noEmit` clean.

## [0.1.2]

### Added

- **CORS Audit page (`/cors`)** — new diagnostic dashboard that flags potential Cross-Origin Resource Sharing problems across every loaded HAR file:
  - Pure analyzer in `utils/corsAnalysis.ts` (`analyzeStore`, `pairPreflights`, `analyzeEntry`) detects nine finding kinds — `preflight-failed`, `preflight-slow` (> 1000 ms), `acao-missing`, `acao-mismatch`, `acao-wildcard-with-credentials`, `method-not-allowed`, `header-not-allowed`, `credentials-flag-missing`, `actual-request-blocked` — with case-insensitive header lookup, comma-separated allow-list parsing, and `null` / wildcard origin handling
  - Preflight-to-actual pairing by `(URL, ACRM-method, time-window)` within `PREFLIGHT_PAIR_WINDOW_MS = 5000` ms; each actual request is consumed by at most one preflight
  - `/cors` page wires the analyzer into a 4-card KPI summary (Total findings, Failed preflights, Slow preflights, Cross-origin requests), a flat issues table sorted error → warning → info, and a click-to-expand Handshake panel showing the request / response CORS headers side-by-side plus the per-finding sent / expected / received detail triplet
  - Collapsible "Preflight pairs" section chains every OPTIONS request to its matching actual request with a single-pill verdict (OK / Warnings / Preflight failed / Actual blocked / No actual request) and Δ start time
  - URL-driven filter state: `?file=`, `?severity=`, `?origin=`, `?expand=<fileIndex>:<entryIndex>` — `expand` deep-links to a specific entry and scrolls it into view on load
- **Discovery links** — home page (`app/page.tsx`) renders a **CORS Audit** pill in the Comparison Summary button group when at least one cross-origin request is captured, with a red error-count badge when `errorCount > 0`. Per-file page (`app/file/[index]/page.tsx`) renders a **CORS Audit →** link next to the file index when that file has any cross-origin entries, deep-linking to `/cors?file={index}`.

### Tests

- Added 45 tests in `__tests__/corsAnalysis.test.ts` — one positive + one negative case per finding kind, plus edge cases (case-insensitive header lookup, comma-separated allow lists with whitespace, wildcard `ACAH`, `null` origin, same-origin skip, pairing window respected). All 152 suites green.

## [0.1.1]

### Changed

- **Content Diff binary fallback now compares by SHA-256 hash** — previously, when at least one of the two selected entries had a binary content type or no captured response body, the fallback panel only displayed byte sizes, leaving users with no way to tell whether two binary responses were equal. The panel now asynchronously computes the SHA-256 hash of each side's stored `responseContent` (via the Web Crypto API, `crypto.subtle.digest("SHA-256", …)`) and renders both 64-character hex digests side-by-side along with the byte sizes. A status banner reports the comparison result:
  - **Identical (matching SHA-256)** — both hashes equal
  - **Different (SHA-256 mismatch)** — hashes differ
  - **Computing SHA-256…** — digest is in flight
  - **No body captured for {baseline | compare | either entry}** — `responseContent` is missing on at least one side (common for binary bodies in many HAR exporters)
  - **Hash error: …** — `crypto.subtle` is unavailable (e.g. non-secure dev context)

### Added

- **`sha256Hex(text: string): Promise<string>`** in `utils/contentDiff.ts` — UTF-8-encodes the input, runs it through `crypto.subtle.digest("SHA-256", …)`, and returns a lowercase hex digest. Throws when the Web Crypto API is unavailable. Used by the binary fallback panel; reusable elsewhere.

### Tests

- Added 6 tests in `__tests__/contentDiff.test.ts` covering `sha256Hex`: NIST canonical vectors for the empty string and `"abc"`, hex-format shape (`/^[0-9a-f]{64}$/`), equality of equal inputs, inequality of different inputs, and large-input correctness.

### Added

- **Cross-file performance dashboard (`/performance`)** — overview page laying every loaded HAR file out side by side:
  - Per-file KPI matrix (total requests, P50/P95/P99 response time, total bytes, error rate) rendered as horizontal bars on a shared per-metric scale so visual length is directly comparable across files
  - Average timing-phase comparison (DNS, Connect, SSL, Send, TTFB, Receive) on a shared millisecond axis
  - Response-time distribution histogram with a shared bucket axis (linear / log toggle) so each file's request-count-per-bucket can be eyeballed against the others
  - Per-content-type performance table (count, total bytes, avg time, p95 time) grouped by file
  - Combined Slowest / Largest top-N lists across all files with file color chips and deep links to the per-file view filtered to the URL
  - File color legend that doubles as a discovery surface for the pair-diff dashboard once ≥ 2 files are loaded
- **Pair diff dashboard (`/performance/diff`)** — dedicated head-to-head comparison page for any two loaded files. Sections:
  - Headline KPI Δ cards with absolute delta + % change and tinted regression/improvement cues (`deltaTone` semantics: lower-is-better for time/bytes/errors)
  - Per-phase timing Δ chart on a shared axis (Base in baseline color, Compare in compare color, Δ labelled per phase)
  - Overlaid 2-color response-time distribution histogram with shared buckets and a linear / log scale toggle
  - Per-content-type Δ table with grouped headers (Count · Bytes · Avg time · p95 time, each split into Base / Cmp / Δ), sortable columns, default sort by `|Δavg time|` desc
  - Biggest Movers — top 10 by `|Δtime|` and top 10 by `|Δsize|`, drawn from URLs present in both runs
  - Top 10 Regressions and top 10 Improvements (one-directional, time-based) with per-URL median, signed Δ, and % change
  - "Only in Base" and "Only in Compare" unique-URL listings, each row deep-linking into the per-file view filtered to that URL
  - Path-mode / Full-URL match-key toggle persisted in the query string alongside `base`, `cmp`, and `scale`
- **"Compare two runs →" discovery links** — added to the home page and the cross-file performance dashboard (visible only when ≥ 2 files are loaded), navigating to `/performance/diff`
- **Per-file view URL search seeding** — `app/file/[index]/page.tsx` now accepts a `?search=` query parameter and pre-populates its filter input with that value, enabling deep links from the diff dashboard's unique-URL lists
- **Performance helper utilities (`utils/perfStats.ts`, `utils/perfFormat.ts`)** — shared math and formatting layer used by both performance pages: percentile/median, timing-phase averages, shared-bucket histogram, content-type aggregation, regressions/improvements, content-type Δ, plus `formatDelta`, `formatPctChange`, and `deltaTone`
- **Sample HAR fixtures (`sample-hars/sample-a.har`, `sample-b.har`, `sample-c.har`)** — small fixture set used for manual verification of the pair diff flows

### Changed

- **`next` upgraded to `^16.2.5`** (from `^16.2.4`) — minor patch bump
- **`next.config.ts`** — added `127.50.100.1` to `allowedDevOrigins` for local development from a non-loopback address
- **`README.md`** — new feature bullets and usage steps for the cross-file dashboard and pair diff dashboard, expanded directory-tree section listing `app/performance/`, `utils/perfStats.ts`, and `utils/perfFormat.ts`
- **`spec.md`** — added §4.10 (Cross-file Dashboard) and §4.11 (Pair Diff Dashboard) describing layout, query-string state, and computed metrics; pipe characters inside backtick'd table cells escaped (`\|`) so GFM tables render correctly
- **`DEPLOYMENT.md`** — step list now states the Next.js 16 minimum Node version (20.9+), the standalone-asset copy step, and the env-var-based PM2 invocation

### Fixed

- **`deploy-vm.sh` broken standalone deployment** — the script ran `npm run build` and started PM2 against `.next/standalone/server.js` without copying `public/` and `.next/static/` into `.next/standalone/`, which would have caused 404s for every JS chunk and every `public/` asset in production. Both first-time and `--update` paths now run `cp -r public .next/standalone/ && cp -r .next/static .next/standalone/.next/` after the build, matching the Next.js 16 standalone docs and the existing `Dockerfile` behaviour.
- **`deploy-vm.sh` PORT/HOSTNAME ignored by the standalone server** — the standalone `server.js` reads `process.env.PORT` and `process.env.HOSTNAME`, not argv, so the previous `pm2 start … -- --port "$PORT"` form was silently dropped (only working because `3000` is the default). The script now exports `NODE_ENV=production PORT="$PORT" HOSTNAME=0.0.0.0` before invoking `pm2 start`, and `pm2 restart` in `--update` mode now passes `--update-env` so env changes propagate on redeploy.

### Tests

- Added `__tests__/perfStats.test.ts` covering percentile, median, timing-phase average, histogram bucket assignment, content-type aggregation, regressions/improvements, and content-type Δ helpers
- Added `__tests__/perfFormat.test.ts` covering `formatDelta`, `formatPctChange`, and `deltaTone` semantics for lower-is-better, higher-is-better, and neutral metrics

## [0.1.0]

### Added

- **Content Diff page (`/content-diff`)** — new page for comparing response body content across HAR entries for the same URL. Features:
  - URL search with live filtering and grouped dropdown (base path as header, full URLs with query strings as sub-items)
  - "Ignore query string" toggle — groups entries by base path so requests to the same endpoint with different query params can be compared side by side
  - Entry table showing HAR file name, full URL (clickable — links to `/compare` page), status, content type, size, and UTC timestamp per entry
  - Baseline / Compare radio selection for any two entries
  - Unified and side-by-side diff modes with line numbers
  - Intra-line character/word-level highlighting on changed lines
  - JSON auto-prettification (2-space indent) before diffing for `application/json` and `+json` content types
  - "Identical" banner when both response bodies match exactly
  - Binary/missing content fallback showing size comparison instead of diff
  - Large payload truncation at 50,000 characters with per-entry "Show full content" toggle
  - Pre-populated via `?url=` query parameter when navigating from the compare page
  - Baseline / Compare metadata cards shown above the diff panel (HAR file name, full URL, status, UTC timestamp)
- **Header Diff page (`/header-diff`)** — new page for comparing request/response headers and cookies between any two HAR entries for the same URL. Features:
  - Same URL search, grouped dropdown, and "Ignore query string" toggle as the Content Diff page
  - Entry table showing HAR file, full URL (links to `/compare`), status, req/res header counts, req/res cookie counts, and UTC timestamp
  - Baseline / Compare radio selection for any two entries
  - Four diff sections: Request Headers, Response Headers, Request Cookies, Response Cookies
  - Color-coded key-value diff table: red `−` for removed, green `+` for added, amber `~` for changed (old value struck through, new value highlighted), no highlight for equal
  - Header names compared case-insensitively per HTTP spec; values compared case-sensitively
  - Multi-value headers matched positionally per name
  - "Identical" banner when all four sections match exactly
  - Metadata bar showing both selected entries (file, URL, status, timestamp) before the diff
  - Pre-populated via `?url=` query parameter
- **"Header Diff" link on compare page** — button added next to "Content Diff" in the URL title area, navigating to `/header-diff?url={encoded}`
- **Sample HAR files** (`sample-hars/`) — three sample files for testing: `sample-a.har` (baseline), `sample-b.har` (modified responses for diffing), `sample-c.har` (query string variants and status changes)

### Fixed

- **Cell zero-value rendering** — `ComparisonTable` now correctly renders `0` for entries with a zero count. Previously `if (!value)` treated `0` as falsy and showed `—` instead.
- **Search filter missing file name field** — The filter input on details pages now matches against the HAR file name in addition to URL, content type, and status code, consistent with the functional spec §4.1.
- **`formatBytes` HAR sentinel handling** — Negative values (e.g. `bodySize: -1`, the HAR spec sentinel for "unknown") now return `'N/A'` instead of `'0 B'`, making unknown sizes visually distinct from genuine zero-byte responses.
- **Unused import removed** — `useSyncExternalStore` was imported but never used in `app/compare/page.tsx`.
- **Duplicate Tailwind dark-mode classes** — Removed conflicting `dark:text-*` utility pairs across `app/page.tsx`, `app/details/page.tsx`, `app/compare/page.tsx`, and `components/ComparisonTable.tsx` where earlier declarations were silently overridden by later ones on the same element.

### Improved

- **`allEntries` memoization** — `store?.analyses.flatMap(...)` in `app/details/page.tsx` and `app/compare/page.tsx` is now wrapped in `useMemo([store])`, avoiding unnecessary recomputation on unrelated re-renders (e.g. sort/page state changes).
- **`HarTimings` type deduplication** — `HarEntry.timings` now references the shared `HarTimings` interface rather than repeating an identical anonymous inline type, so the timing shape is defined in exactly one place.

### Tests

- Added Vitest + `@testing-library/react` test suite (`__tests__/`)
- Bug condition exploration tests confirming all three behavioural bugs were present before fixes
- Preservation property tests locking in correct baseline behaviour as a regression guard
- Property-based tests (via `fast-check`) for `contentDiff.ts` utilities covering identity detection, diff line classification, line number assignment, intra-line span reconstruction, JSON prettification round-trip, and truncation correctness
