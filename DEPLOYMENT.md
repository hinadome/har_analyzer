# Deployment Guide — HAR Analyzer

HAR Analyzer is a **client-only** Next.js app: HAR parsing, IndexedDB persistence (v2 hot metadata + cold body blobs), privacy redaction, and all analysis run in the browser. The server only serves static assets and the App Router shell — no upload API, accounts, or server-side storage.

Production deploys remain **`output: 'standalone'`** with the usual `public/` + `.next/static/` copy (Dockerfile and `deploy-vm.sh`). New client routes (`/slow`, `/waterfall`) and the global domain filter need **no new server env vars** — they ship in the Next.js build. Builds are slightly larger (more panels); the optional HAR parse **Web Worker** still lives under `.next/static/` and is included by the existing static copy step.

## Pre-deploy checklist (recommended)

Run locally or in CI before shipping:

```bash
npm ci
npm test          # Vitest suite (436+ tests)
npm run build     # must succeed with output: 'standalone'; confirm /slow and /waterfall in the route table
```

Manual smoke after deploy (see [Post-deploy verification](#post-deploy-verification) below):

1. Open `/` — privacy banner (first visit), upload zone, optional redaction toggle
2. Upload a sample HAR — insight strip, Tools row (includes **Slow responses** + **Waterfall**), primary CTA
3. Upload `sample-hars/fixture-redirects.har` — header **Domain** select appears (≥2 hosts); pick `auth.example`, confirm tools/insights narrow; **All domains** restores full view
4. Open `/slow` — threshold default 3000 ms; bottleneck chips; collapsed rows show pathname + muted host (`hostOf`); host hides when Domain filter is active; filter controls share one height/type size; optional deep link to `/content-search?minTime=3000` or `/waterfall`
5. Open `/waterfall` — single-file timeline; try **Slow only (>3s)**; phase-colored bars; row labels show pathname + muted host (hidden under Domain filter); filter bar matches Slow control styling
6. Open `/performance` — confirm **Per Domain Performance** (Count · Bytes · Avg · P95; present with ≥2 hosts, e.g. `fixture-redirects.har`; hidden after Domain filter leaves one host), then Per Content-Type; confirm **Slow responses (>3s)** preview (host subline when Domain = All); reload the page and confirm it loads (no hooks crash)
7. If the capture has cross-origin traffic — `/cors` shows KPIs + **CORS requests** inventory even when findings are zero. Confirm `Sec-Fetch-Mode: no-cors` rows are not flagged as ACAO errors; Cookie-less Bearer APIs should not show credentials-flag findings.
8. Open `/entry-diff` — search a pathname (e.g. `/hello`); confirm **Selected path** and multi-host entries. Confirm **Search by path** matches the pathname only — a needle that appears solely in a host or query string must **not** surface the path; tick **Match full URL** to search the whole URL (host + path + query). Pick baseline + compare; switch **Headers | Content** tabs (status chips on each tab)
9. **Headers** tab — four section cards in a 2×2 grid; **Content** tab — body diff or **no body** / **binary** badges; when both bodies are base64-encoded text, a **Decode base64** toggle diffs the decoded UTF-8, and toggling **Show full content** / **Show less** on a decoded (often single-line) body stays responsive — no tab freeze (intra-line word diff is capped past `INTRA_LINE_DIFF_MAX`); no duplicate-key console errors
10. Legacy `/content-diff` and `/header-diff` redirect with `?section=` preserved
11. Open `/mime-mismatch` — mismatch rows; Tools badge count; optional **Show unverified extensions**
12. Open `/cache-validator` — path groups with ETag or Last-Modified drift; **W** / **S** ETag chips; expand entries; Tools badge count; optional **Show paths with no cache validators**
13. Entry detail — when HAR `content.mimeType` is `x-unknown` but `Content-Type` header is real, summary shows split (effective type + amber HAR vs header note); Content Types counts use effective type. For a non-binary body that is base64-encoded text, a **Decode base64** toggle swaps the body view (and copy) to the decoded UTF-8. Expand **cURL Command** (between the Request and Response cards) and confirm a valid `curl` command is generated; for a POST/PUT/PATCH/DELETE confirm the amber body note appears; **Copy** copies the command to the clipboard. Entry detail remains reachable under an active domain filter (unfiltered store).
14. Open `/anomalies` — hub with four category cards; Tools **Anomalies** badge; drill into `/anomalies/status`, `/size`, `/encoding`, or `/cache-policy`; expand path groups
15. On `fixture-redirects.har` — Tools **Redirects** badge; open `/redirects`, expand the login chain (hop-to-hop cookie/header Δ), confirm broken `/legacy` chain; open `/entry/0/0` and confirm the **Redirect chain** card + **View in Redirects →**
16. Optional: enable worker parse and upload a ≥ 5 MB HAR (see [Build-time options](#build-time-options))
17. Open `/content-search` — enter a string in **Body contains**; confirm the "Loading bodies…" indicator while bodies fetch, highlighted match snippets on expand, **Time** column, and the "N bodies searched / M without a captured body" summary. Try **Min time** / **>3s**. Enable **Decode base64** and confirm matches inside base64-encoded bodies appear (snippets show decoded text) and the summary reports "N base64-decoded". With redaction enabled on upload, confirm there is nothing to search (bodies omitted)
18. **Security hardening** — with redaction enabled, re-upload or remove a file and confirm response bodies are not available on entry detail; `/kv-search` and `/content-search` regex mode show a timeout warning on pathological patterns; `/compare` does not link `javascript:` URLs
19. Open `/details?type=url` (**All URLs**, via the Full metrics table "Unique URLs" row) — confirm URLs are grouped under **hostname section headers** (`host · N URLs · M hits`); expand/`/compare` links and per-file hit columns still work
20. With ≥ 2 files, open `/performance/diff` — in **Only in Base** / **Only in Compare**, confirm URLs are grouped under **hostname headers** and each list has its own **Filter URLs…** box (case-insensitive; header shows `shown / total`; "No URLs match …" when nothing matches); column sort still applies within each host group

---

## Option A: Docker / Docker Compose

### Prerequisites

- Docker 24+ and Docker Compose v2

### Quick start

```bash
# Clone the repository
git clone https://github.com/hinadome/har_analyzer.git
cd har_analyzer

# Build and run
docker compose up -d

# View logs
docker compose logs -f

# Stop
docker compose down
```

The app is available at **http://localhost:3000**.

### Build image manually

```bash
docker build -t har-analyzer:latest .
docker run -d --name har-analyzer -p 3000:3000 --restart unless-stopped har-analyzer:latest
```

To bake in the optional large-HAR parse worker (≥ 5 MB files) at **build** time:

```bash
docker build \
  --build-arg NEXT_PUBLIC_HAR_PARSE_WORKER=1 \
  -t har-analyzer:latest .
```

Or in `docker-compose.yml`, uncomment / set `build.args` (see file comments).

The Dockerfile copies `public/`, the standalone server tree, and **all of** `.next/static/` into the runtime image. That includes worker chunks emitted under `.next/static/chunks/` and `.next/static/media/` — no separate worker copy step is required.

### Health check

Docker automatically checks `http://localhost:3000/` every 30 s.
Inspect status with:

```bash
docker inspect --format='{{.State.Health.Status}}' har-analyzer
```

### Updating to a new version

```bash
git pull
docker compose build --no-cache
docker compose up -d
```

---

## Option B: VM (Ubuntu / Debian) with PM2

### Prerequisites

- Ubuntu 22.04+ or Debian 11+ VM
- Node.js 22 (installed automatically by the script)
- User with `sudo` privileges
- Outbound internet access (to install Node.js and clone the repo)

### First-time deployment

```bash
# Download and run the script
curl -fsSL https://raw.githubusercontent.com/hinadome/har_analyzer/main/deploy-vm.sh -o deploy-vm.sh
bash deploy-vm.sh
```

The script:

1. Installs Node.js 22 via NodeSource (Maintenance LTS until 2027-04-30; Node.js 20 reached End-of-Life on 2026-04-30. Next.js 16 itself only requires ≥ 20.9, but we track an actively-supported LTS line.)
2. Installs PM2 globally
3. Clones `https://github.com/hinadome/har_analyzer.git` to `~/har_analyzer`
4. Runs `npm ci`, then **`npm test`**, then `npm run build`, then prunes devDependencies
5. Copies `public/` → `.next/standalone/public/` and `.next/static/` → `.next/standalone/.next/static/` (required by Next.js standalone output — same layout as the Dockerfile; **worker assets live under `.next/static/` and are included**)
6. Starts the app under PM2 with entry point `.next/standalone/server.js` and `NODE_ENV=production`, `PORT=3000`, `HOSTNAME=0.0.0.0` exported into the process environment
7. Configures PM2 to restart on system reboot via `systemd`

To enable the optional parse worker for all users without per-browser `localStorage`, export before install/update:

```bash
export NEXT_PUBLIC_HAR_PARSE_WORKER=1
bash deploy-vm.sh
```

### Updating

```bash
bash ~/har_analyzer/deploy-vm.sh --update
```

Pulls latest code, rebuilds, and restarts the PM2 process.

### Useful PM2 commands

| Command                    | Description         |
| -------------------------- | ------------------- |
| `pm2 status`               | Show all processes  |
| `pm2 logs har-analyzer`    | Stream logs         |
| `pm2 restart har-analyzer` | Restart the process |
| `pm2 stop har-analyzer`    | Stop the process    |
| `pm2 delete har-analyzer`  | Remove from PM2     |

### Accessing the app

The app listens on **http://localhost:3000**.  
To expose it publicly, configure a reverse proxy (nginx example below).

#### nginx reverse proxy (optional)

```nginx
server {
    listen 80;
    server_name example.com;

    location / {
        proxy_pass         http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header   Upgrade $http_upgrade;
        proxy_set_header   Connection 'upgrade';
        proxy_set_header   Host $host;
        proxy_cache_bypass $http_upgrade;
    }
}
```

```bash
sudo apt-get install -y nginx
sudo nano /etc/nginx/sites-available/har-analyzer  # paste config above
sudo ln -s /etc/nginx/sites-available/har-analyzer /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```

---

## Environment variables

### Runtime (server)

| Variable   | Default      | Description                     |
| ---------- | ------------ | ------------------------------- |
| `PORT`     | `3000`       | HTTP port the server listens on |
| `HOSTNAME` | `0.0.0.0`    | Bind address                    |
| `NODE_ENV` | `production` | Runtime environment             |

Set custom values in `docker-compose.yml` (Docker) or via PM2 ecosystem file (VM).

### Build-time options

| Variable | Default | Description |
| -------- | ------- | ----------- |
| `NEXT_PUBLIC_HAR_PARSE_WORKER` | unset (`0`) | When set to `1` at **build** time, enables the Web Worker parse path for HAR files ≥ 5 MB. Users can also opt in per browser with `localStorage.setItem('har_parse_worker', '1')`. Main-thread parsing remains the fallback if the worker fails to load. |

No server env vars are required for IndexedDB v2, privacy banner, credential redaction, or the global domain filter — those are entirely client-side (`localStorage` / IndexedDB).

### Anomaly detection thresholds (client-side)

Pathname grouping ignores query strings (same as entry diff). Constants are defined in `utils/anomalies/analyze.ts` and are not configurable at deploy time.

| Check | Flag when |
| ----- | --------- |
| Status | ≥2 entries on pathname, distinct status codes |
| Size drift | ≥2 entries with `content.size` > 0, and **max/min ≥ 2** or **max − min ≥ 10 KB** |
| Encoding drift | ≥2 entries on pathname, distinct `Content-Encoding` (missing = identity) |
| Large uncompressed | ≥1 entry: compressible type, no `Content-Encoding`, `content.size` ≥ **50 KB** |
| Cache policy | ≥2 entries on pathname, >1 distinct `Cache-Control` or >1 distinct `Vary` (among entries that send each header) |

---

## Post-deploy verification

After Docker or VM deploy, confirm the **0.2.0** UI and assets load correctly:

| Check | What to expect |
| ----- | -------------- |
| Home `/` | Upload zone; dismissible **HARs can contain credentials** banner on first visit; **Redact credentials before saving** checkbox (off by default; omits response bodies from IndexedDB when enabled) |
| Upload | Progress line shows file name while parsing; data persists across refresh (IndexedDB v2) |
| Insight strip | Request/error/size totals; CORS chip only when audit has errors/warnings (clean CORS via Tools **clear**); **Slow responses** chip when any request &gt;3s; **Tools** row (Slow responses, Waterfall, CORS, MIME mismatch, Cache validator, Anomalies, Redirects badges); comparison table behind **Full metrics table** |
| Domain filter | With multi-host HARs (e.g. `fixture-redirects.har`), header **Domain** select appears; selecting a host scopes tools/insights; files without that host show empty/zero, indices stay stable; **All domains** clears. Preference survives refresh (`har_domain_filter`) |
| Performance `/performance` | KPI matrix, timing phases, histogram, **Per Domain Performance** (above content-type; omitted when &lt;2 hosts), Per Content-Type, Slow preview, Combined Top-N |
| Slow `/slow` | Threshold default 3000 ms; bottleneck chips; file + bottleneck filters; pathname + muted `hostOf` on collapsed rows (omitted when Domain filter active); unified `h-9` / `text-sm` filter controls; deep links to entry / content-search / waterfall |
| Waterfall `/waterfall` | Single-file timeline; min-time / URL / limit filters; phase-colored bars; row labels pathname + muted `hostOf` (omitted when Domain filter active); filter bar matches Slow control styling |
| CORS `/cors` | Page title **CORS** (not "CORS Audit"); when cross-origin traffic exists but audit is clean, **CORS requests** table lists entries (not an empty dead-end). Uses `Sec-Fetch-Mode` to avoid false ACAO errors on `no-cors` / navigations; credentialed = Cookie only |
| Entry diff `/entry-diff` | Search a pathname; **Selected path** banner; unified entry table. **Search by path** matches pathname only (host/query text does not surface unrelated paths); **Match full URL** searches the whole URL. **Headers | Content** tabs with status chips. Headers: 2×2 section cards. Content: body diff or **no body** / **binary** badges. Bodies load only on Content tab. When both bodies are base64-encoded text, a **Decode base64** toggle diffs the decoded UTF-8; **Show full content** on a decoded single-line body stays responsive (intra-line word diff capped past `INTRA_LINE_DIFF_MAX`). No duplicate-key console errors |
| Legacy redirects | `/content-diff` → `?section=content`; `/header-diff` → `?section=headers` |
| MIME mismatch `/mime-mismatch` | Mismatch table (effective Content-Type); insight strip card when mismatches exist; **Show unverified extensions** off by default; Tools badge count |
| Cache validator `/cache-validator` | Pathname groups with ETag or Last-Modified drift; weak (**W**, dashed) vs strong (**S**) ETag chips; expandable entry list; insight strip + Tools badge; **no-validator** paths toggle |
| Anomalies `/anomalies` | Hub + four categories (status, size, encoding, cache-policy); unique-path Tools badge; correlation strip for multi-check paths; expandable entry lists; see [thresholds table](#anomaly-detection-thresholds-client-side) |
| Redirects `/redirects` | KPI cards (chains / hops / broken / longest); file scope + **Broken chains only**; expand row for hop timeline + header/cookie Δ; entry detail **Redirect chain** card when applicable. Smoke with `fixture-redirects.har` |
| All URLs `/details?type=url` | URL groups rendered under **hostname section headers** (`host · N URLs · M hits`, hosts a–z); per-file hit columns, Avg Size/Time, expand-to-entries, and `/compare` links intact |
| Content-Type resolution | Entry detail split when HAR MIME is junk (`x-unknown`) but header is real; **from header** / **≠ HAR** chips in list tables; Content Types counts use effective type |
| Entry detail cURL card | Expand **cURL Command** on any `/entry/[file]/[index]` — a valid `curl` command is shown; GET has no `-X`; non-GET has `-X METHOD`; `Host` / `Content-Length` / `Transfer-Encoding` / `Connection` are absent; `--compressed` present when `Accept-Encoding` was in the request; amber body note shown for POST/PUT/PATCH/DELETE; Copy copies the command |
| Search content `/content-search` | Opened from Tools as **Search content**. **Body contains** needle (contains / exact / regex) + optional **URL contains** pre-filter + optional **Min time (ms)** / **&gt;3s** + file scope; **Time** column on results; bodies load on demand (**Loading bodies…** indicator) and are cached by `bodyId`; expand rows for highlighted match snippets; summary reports bodies searched vs. without a captured body; **Decode base64** toggle searches the decoded UTF-8 of base64-encoded bodies (summary reports "N base64-decoded"); nothing to search when redaction omitted bodies on upload |
| Security hardening | `?expand=` capped at 512 chars; kv-search and content-search regex timeout on pathological patterns; `/compare` external URL link only for `http:` / `https:` |
| Pair diff `/performance/diff` | KPI Δs, timing-phase Δs, overlaid histogram, per-content-type Δs, movers, regressions/improvements. **Only in Base** / **Only in Compare** unique-URL lists grouped under **hostname headers**, each with its own **Filter URLs…** box (case-insensitive; `shown / total`; "No URLs match …" empty state); column sort applies within each host group |
| Static assets | No 404s for `/_next/static/chunks/*` in browser devtools (if chunks 404, the standalone static copy step was skipped or the dest path was wrong — must be `.next/standalone/.next/static/`) |
| Worker (optional) | With worker enabled, upload a large HAR — parse completes; if worker chunk 404s, app falls back to main-thread parse (check console) |

Sample files in `sample-hars/` are suitable for smoke tests. Use **`fixture-audits.har`** for deterministic audit triggers (MIME, cache validator, anomalies, Content-Type split) and **`fixture-redirects.har`** for redirect-chain review — see `sample-hars/README.md`. General samples (`sample-a` … `sample-c`) are clean traffic for pair diff; they do not trigger audit findings. Worker path will not activate on these small files unless you use a multi-MB capture.

### Node.js and build warnings

- Production Docker/VM images use **Node 22 LTS** (see `Dockerfile`, `deploy-vm.sh`).
- Local dev on **Node 26+** requires Tailwind **≥ 4.3.1** to avoid `DEP0205` (`module.register()` deprecated). This repo pins `tailwindcss@^4.3.3`.
- If you see the warning after `npm ci`, run `npm ls tailwindcss @tailwindcss/node` and confirm 4.3.1+.

---

## What did **not** change for ops

- Still **standalone** output only — no `output: 'export'` / static hosting without Node.
- No database, Redis, or backend secrets to configure.
- **Clear all** / IndexedDB data stays in each user's browser; redeploying the server does not wipe user HAR data (nor migrate it — legacy v1 blobs migrate client-side on load).
- Reverse-proxy and TLS setup unchanged (nginx example below still applies).
