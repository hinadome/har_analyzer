# Waterfall — domain on each row

## Goal

Show the request **domain** on each `/waterfall` row label, matching `/slow` so multi-host captures stay scannable without opening entry detail.

## Decision (locked)

- **Two-line URL label** (no new Domain column):
  1. Pathname link (unchanged)
  2. Muted `hostOf(entry.url)` subline
  3. Existing duration / start-offset line under both
- When the **global domain filter** is active (`domainFilterActive`), **omit** the host subline.
- Reuse `hostOf` from `utils/hostname.ts`.
- Slightly increase the timeline row height so the phase bar still aligns with a taller label.

## Tasks

- [x] Pass `showHost` into `WaterfallChart` / `WaterfallRowView`
- [x] Render host subline; hide when domain filter active
- [x] Wire `showHost={!domainFilterActive}` from `app/waterfall/page.tsx`
- [x] Brief README / CHANGELOG / spec note
- [x] DEPLOYMENT.md + `deploy-vm.sh` + `sample-hars/README.md` smoke/hints
