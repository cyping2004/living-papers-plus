# Architecture

Living Papers Plus leaves `upstream/` read-only. The upstream `lpub` compiler
remains the author-time compiler; this repository adds the four runtime layers
around its content bundle.

| Layer | Module | Responsibility |
| --- | --- | --- |
| Content | `lp-ext/` | External Jupyter preprocessing, stable-ID manifest, static PDF and parameter snapshots. |
| Runtime | `edge/` | Single Node process for bundles, views, asset delivery, LRU cache, SQLite sessions, Yjs updates, handoff and metrics. |
| Terminal | `reader/` | Same-origin reader views, session sync, QR handoff entry, and Service Worker offline cache. |
| Governance | `governance/` | HTML/AST/PDF/hash checker and an Edge-hosted metrics/report page. |

The boundaries are fixed by `contracts/`: the manifest is an immutable content
bundle contract; session and log schemas describe runtime state; OpenAPI covers
the Edge endpoints. Edge reads bundles but never changes their AST or source.

`docker compose up` starts only the `app` service. Its `edge-data` named volume
holds SQLite session/Yjs state. Chromium use is restricted to trusted local
compilation under the documented Rootless Docker `seccomp=unconfined` setting.
