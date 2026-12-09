# Slow responses — domain on collapsed row

## Goal

Show the request **domain** on each `/slow` table row without expanding, so multi-host HARs are scannable at a glance.

## Decision (locked)

- **Two-line URL cell** (no new Domain column):
  1. Pathname link (unchanged)
  2. Muted `hostOf(entry.url)` subline
  3. Existing relative time bar under both
- When the **global domain filter** is active (`domainFilterActive`), **omit** the host subline — every visible row shares that host.
- Reuse `hostOf` from `utils/hostname.ts` (same identity as the Domain select).
- Apply the same pattern on `/performance` **SlowPreviewTable** (pathname + host subline; hide host when domain filter active).

## Tasks

- [x] Pass `showHost` / `domainFilterActive` into `SlowTable` / `SlowPreviewTable`
- [x] Render host subline in `SlowRow` URL cell
- [x] Mirror on preview table (pathname + host, not truncated full URL)
- [x] Brief README / CHANGELOG note
- [x] DEPLOYMENT.md + `deploy-vm.sh` + `sample-hars/README.md` smoke/hints (shared with waterfall host-on-row)
