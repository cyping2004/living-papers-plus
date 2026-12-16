# Contract changelog

## 1.1.0 — 2026-12-16

- Added `POST /papers/{id}/baseline` to record the current content fingerprint,
  artifact hashes and node hashes as the governance baseline.
- Expanded `GET /papers/{id}/verify` and `GET /governance/report` results with
  `bundleJs` artifact checks, browser runtime hash verification, local dependency
  mirror verification, content fingerprint/HMAC signature and baseline diff.
- Documented SSE presence query parameters and `ready/presence/session/annotations`
  events for online members and view/section collaboration sync.
- Added the generic local dependency mirror route `/reader/vendor/{path}`.
- Added optional `bundleJs` artifact to the manifest contract.

## 1.0.0 — 2026-12-11

- Added the `GET /handoff/{sid}` QR handoff page to the Edge API contract.
- Added optional rule-generated figure `outputs.assistive.altText` to the
  manifest contract.
- Added `GET /governance/report` and `GET /metrics` to the Edge API contract.
- Added Yjs annotation synchronization at `GET/POST /sessions/{sid}/annotations`.

## 1.0.0 — 2026-12-10

- Introduced the initial content manifest, session, and edge request-log
  schemas plus the edge OpenAPI description.
