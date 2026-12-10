# Stage 2 upstream baseline

Upstream commit: `2d3fb6a3c583234a1e99bbfeeada139b8041b0aa`.

| Check | Result | Evidence |
| --- | --- | --- |
| `npm install` | passed | 930 packages installed; 62 audit vulnerabilities reported by npm |
| `npm run build` | passed | Lerna built `@living-papers/runtime` |
| `npm run test` | 64 passed, 1 failed | citation compiler test exceeded its 10 s timeout while resolving a DOI remotely |
| Barnes–Hut | passed | 3 s; 2 output files |
| Old Faithful | passed | 8 s; 2 output files |
| Pyodide | passed | 3 s; 3 output files |
| Knitr | passed after image dependencies added | 4 s; 7 output files |
| Fast KDE | failed | Semantic Scholar/DOI request `ECONNRESET`; 9 partial files |
| Reactive | failed | Rootless Docker Chromium namespace sandbox restriction |

Follow-up verification resolved the Rootless Chromium startup restriction with
the trusted-local `seccomp=unconfined` Compose setting. A demo DOI cache was
seeded through the upstream file-cache API; HTML, AST, API module, and knitr
PNG artifacts then generated successfully without a Semantic Scholar request.
PDF remains blocked by an upstream static-conversion defect: Puppeteer reports
`Node has 0 width` while the LaTeX output transform screenshots the Observable
figure. The same error persists with PNG conversion and `hide=static`.

The external `lp-ext` wrapper subsequently replaced that figure with a
parameter-matched R-generated PNG and produced `demo-static.pdf` successfully
in 3.22 seconds. It leaves upstream unchanged and retains the source demo's
interactive HTML version.

All example builds were performed from temporary container copies. The
`upstream/` submodule was not modified.

