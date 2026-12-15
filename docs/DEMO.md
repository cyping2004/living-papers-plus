# Eight-minute demonstration

Prerequisite: build the demo content package once.

```bash
docker compose -f docker/docker-compose.yml run --rm --user node app \
  npm --workspace @living-papers-plus/lp-ext run bundle -- \
  papers/demo/demo.md bundles/demo/0.1.0
docker compose -f docker/docker-compose.yml up
```

Open `http://localhost:3000/` in a browser.

1. Show the desktop paper and its interactive slider/citation/cross-reference.
2. Select **Mobile**, **Assistive**, and **Static**. The static view links to
   the generated PDF; assistive view exposes the rule-generated figure text.
3. Select **Continue on device**. Scan the SVG QR code or open its link to
   restore the same reading session on a second device.
4. Open `http://localhost:3000/governance/` to show content version, cache,
   session count, and recent fallback/cache events.
5. Disconnect the browser from the network after the first load and revisit a
   static section: the Service Worker has cached manifest-declared assets and
   static views.
6. Rebuild after editing `papers/demo/demo.md`; point out the Jupyter result,
   multi-parameter PDF snapshots (`n=2,8,20`), and regenerated manifest.

Pre-flight automation:

```bash
docker compose -f docker/docker-compose.yml run --rm --user node app \
  npm --workspace @living-papers-plus/reader run test:demo
```

The automated flow verifies Reader loading, cache miss/hit, session persistence,
QR handoff, Yjs annotation merge, static render fallback, accessibility text,
and governance reporting.
