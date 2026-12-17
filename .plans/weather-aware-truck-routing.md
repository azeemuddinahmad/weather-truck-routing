# Task: Weather-aware truck routing (Spotter assessment)

## Context

React + Django app that recommends the safest truck route by weather, load weight and travel time.
The user enters origin, destination, departure time and load weight. The app fetches 3 route options,
samples weather at checkpoints every 10/25/50 miles at the truck's ETA, classifies risk with the
spec's rules and recommends a route. It shows routes, checkpoints, risk levels, ETAs and summaries on
a map, plus a weather heatmap along the corridor with a 0–48 h forecast slider. Grading: 40% route,
weather, risk and recommendation logic; 40% UI, map and heatmap smoothness and performance; 15% code
quality; 5% docs and walkthrough. Deliverables: GitHub repo, hosted app, 5–10 min Loom walkthrough.
Everything must cost $0 with no card. Services: TomTom (truck routing, search and suggestions),
Open-Meteo (weather), MapLibre GL via react-map-gl/maplibre with OpenFreeMap tiles, Vercel Hobby
(the React app on the CDN, Django as a Python function in the same project).

## Phase 1 — Scaffold, tooling and CI

**Objective:** an empty but runnable backend and frontend, with tests, lint and CI wired through a Makefile.

- [x] 1.1 Root `Makefile` with `help` as the default target and `setup`, `dev`, `test`, `lint`, `format`, `build` wrapping both apps. Check: `make help` lists every target with its description.
- [x] 1.2 Django + DRF project in `backend/` with settings from env, a `GET /api/health` endpoint and pytest-django. Check: `make test` runs a passing health test.
- [x] 1.3 Vite + React + TypeScript app in `frontend/` with Vitest + Testing Library, ESLint and Prettier, and a dev proxy from `/api` to Django. Check: `make test` and `make lint` cover both apps; `make dev` serves both.
- [x] 1.4 `.gitignore`, `.env.example` (with `TOMTOM_API_KEY`) and a README stub. Check: no secrets or build output are tracked.
- [x] 1.5 GitHub Actions workflow running `make lint` and `make test` on every PR. Check: it passes on the phase 1 PR.

## Phase 2 — Risk rules, driving schedule and ranking

**Objective:** pure, fully tested domain logic (no I/O) for checkpoint risk, rest breaks and route ranking.

- [x] 2.1 Risk rules as one data table (thresholds and load rules), plus a classifier for each condition (wind mph, rain in/hr, snow in/hr) that reads it. Check: tests at every threshold edge.
- [x] 2.2 Checkpoint level is the worst of wind (after load rules), rain and snow. It carries a reason naming the deciding condition, and whether a load rule raised it (e.g. "Wind 38 mph + 42,000 lb → Severe"). A missing forecast gives Unknown. Check: tests at the edges of both wind and weight (30,000/30,001 lb; 40,000/40,001 lb), and for Unknown.
- [x] 2.3 Shared golden cases file (inputs → level and reason) that the Python tests run now and the TypeScript tests run in phase 4. Check: pytest runs every case.
- [x] 2.4 Driving schedule: turns cumulative driving time into clock time under simplified rules for truck drivers' hours. A 30-min break comes after 8 h of driving; driving stops at 11 h, or 14 h after coming on duty; then 10 h off. Output is ETAs plus rest stops (start, end, mile). Check: tests for short, 1-day and multi-day trips.
- [x] 2.5 Route scoring: miles at each level, mile-weighted average risk, Unknown miles and total trip time. Check: tests on hand-built checkpoint lists.
- [x] 2.6 Recommendation ranking with a short reason naming the deciding criterion and its values. Check: one test for each criterion deciding the outcome, plus a tie.

## Phase 3 — Trip planning API

**Objective:** `POST /api/trips/plan` returns 3 routes with checkpoints, ETAs, rest stops, weather, risk, summaries and a recommendation.

- [x] 3.1 Confirm that TomTom's terms allow drawing its routes on the OpenFreeMap basemap, and find what may be cached. Check: findings reported. A conflict goes back to the main agent before 3.2.
- [x] 3.2 TomTom client: suggestions for origin and destination, and truck routes with the load's weight and 2 alternatives. Each route is parsed into a polyline with cumulative distance and driving time, built from per-instruction travel times. Check: tests against recorded fixtures.
- [x] 3.3 When TomTom returns fewer than 3 routes, add candidates routed via offset waypoints and drop near-duplicates; if 3 still can't be found, return what exists with a notice. Check: fixture tests for 1, 2 and 3 returned routes.
- [x] 3.4 Checkpoint sampler: points every 10, 25 or 50 miles plus the destination. Each has a mile marker and an ETA from the phase 2 driving schedule. Check: tests on synthetic polylines, including a final short segment and a rest stop between checkpoints.
- [x] 3.5 Open-Meteo client for checkpoints. Calls are batched and deduplicated, and points are snapped to a fixed lattice so the cache can be reused. Each checkpoint uses the hour that covers its ETA. If Open-Meteo refuses (429) or fails, affected checkpoints become Unknown and the response carries a notice. Check: fixture tests, including hour-boundary ETAs and a 429.
- [x] 3.6 Endpoints `GET /api/places/suggest`, `POST /api/trips/plan` (origin, destination, departure, load lb, interval) and `GET /api/risk-rules` (the 2.1 table), with input validation returning 400. Check: API tests with mocked providers.
- [x] 3.7 `make smoke` target that plans a real long-haul trip (Chicago, IL → Denver, CO) with the live key. Check: it returns 3 routes with checkpoints, rest stops and a recommendation.

## Phase 4 — Corridor heatmap data

**Objective:** the browser gets a risk level for every corridor grid point, for every hour from 0 to 48, using the same rules as the checkpoints.

- [x] 4.1 Corridor grid in the plan response: an evenly spaced lattice within a buffer around the routes, with spacing scaled to trip length and a cap of about 150 points. Check: tests for even spacing, coverage and the cap.
- [x] 4.2 TypeScript risk classifier driven by `/api/risk-rules`. Check: Vitest runs every shared golden case from 2.3 and gets the same results.
- [x] 4.3 Browser data layer: fetches hourly Open-Meteo forecasts for 0–48 h from departure for the grid points in a few batched requests, classifies each point and hour, and builds a compact array of 49 levels per point. A refusal or failure shows "heatmap temporarily unavailable" while the routes still work. Check: tests with mocked fetch, including a 429.

## Phase 5 — Trip form, map and route summaries

**Objective:** a driver can plan a trip and compare the 3 routes on the map and in the summaries.

- [x] 5.1 Trip form: origin and destination with debounced suggestions, departure date/time, load weight (lb) and interval (10/25/50, default 25), with client-side validation. It offers one-click example trips, including a windy I-80 trip (Salt Lake City → Cheyenne). The page calls `/api/health` on load so Django is already running. Check: component tests.
- [x] 5.2 Map: the 3 routes drawn as GeoJSON layers with the recommended one highlighted, fitted to bounds. Checkpoints are coloured by level, with a popup showing mile, ETA, wind, gust, rain, snow, level and its reason. Rest stops have their own marker. Check: tests for the data-to-GeoJSON mapping.
- [x] 5.3 Route panel: distance, driving and total time, arrival, miles per level, average risk, a mile-by-mile risk strip, and a recommendation badge with its reason. Selecting a route highlights it on the map. Loading, error, fewer-routes and Unknown-weather states are covered. Check: component tests.
- [x] 5.4 Browser check of the smoke trip and the I-80 example on the local app. Check: every item in this phase is visible and correct.

## Phase 6 — Heatmap, slider, performance and end-to-end test

**Objective:** a smooth 0–48 h corridor heatmap tied to the trip, with no lag in the map or UI.

- [x] 6.1 Heatmap layer under the routes, built from the phase 4 data. The slider (0–48 h, labelled in local time) changes only the layer's paint/weight expression. A legend shows the risk colours. Check: tests for frame-selection logic.
- [x] 6.2 A truck marker on each route shows where the truck is at the slider's hour, following the driving schedule (it stays still during rest stops). Check: tests for position interpolation, including during rest.
- [x] 6.3 Performance: slider updates throttled to animation frames, no network calls or React re-renders of map data per step, memoized GeoJSON, heatmap loaded after routes. Check: a browser check of a slider drag shows no requests and no long tasks.
- [x] 6.4 Layout usable at laptop and mobile widths; labelled form fields, and a slider usable from the keyboard. Check: browser check at both widths.
- [x] 6.5 Playwright end-to-end test of the main flow against a mocked API (plan a trip, see routes and recommendation, move the slider), run by `make` and in CI. Check: it passes locally and in CI.

## Phase 7 — Deploy and docs

**Objective:** a hosted app on Vercel Hobby and docs that explain how it works.

- [x] 7.1 Vercel config: the built React app served from the CDN, and `/api/*` routed to Django as a Python function. Check: a local production-like run serves the full app.
- [x] 7.2 README: setup, make targets, a Mermaid architecture diagram and data flow, risk, schedule and ranking rules with the assumptions listed under Constraints, API reference, providers and attribution, limitations.
- [x] 7.3 Deploy to Vercel through Git integration. The user imports the repo (production branch `release`) and sets `TOMTOM_API_KEY` and `DJANGO_SECRET_KEY` for Production and Preview. PR #7 was merged before the import (Vercel's import page needs `vercel.json` on `release`; the user approved), so production is browser-checked and deploy fixes go through a follow-up PR, whose preview is checked before it merges. The production URL is added to the README. Check: the smoke trip and the I-80 example work in production.
- [x] 7.4 Measure the first-API-call cold start on the hosted app, with the warm-up call in place. Check: timings recorded. If the delay is still noticeable, it goes back to the user, since moving the API to Alwaysdata is their call.
- [x] 7.5 A 5–10 min Loom walkthrough outline in `docs/walkthrough.md` for the user to record.

## Phase 8 — UI refresh: dark dispatch console

**Key objective:** a modern dark "dispatch console" look in which the map, heatmap and risk colours stand out, with styling and layout changes only.

- [x] 8.1 Theme: using the `frontend-design:frontend-design` skill, replace the road-sign theme in `frontend/src/index.css` with dark design tokens (colour, type scale, spacing, radii, elevation) and a modern free font, self-hosted or system, which also drops the Google Fonts request. Risk colours stay colour-blind safe. Check: text, controls and risk chips pass WCAG AA contrast on the dark surfaces.
- [x] 8.2 Layout: a full-bleed map with floating translucent panels (trip form, routes and summaries, slider dock, legend) on desktop. On phones, panels stack or use a bottom sheet with no sideways scroll, and the slider dock stays sticky. Check: screenshots at 1440 px and 390 px.
- [x] 8.3 Map: a dark basemap (an OpenFreeMap dark style, or a dark recolour of the current one) with readable labels. Route lines, checkpoints, rest stops, truck markers, popups and the heatmap palette are retuned for dark, and attribution stays visible. Check: the heatmap reads clearly at 0, 24 and 48 h.
- [x] 8.4 Polish: subtle transitions (panel entry, route selection, loading states) that honour `prefers-reduced-motion`, with no layout shift and visible focus rings.
- [x] 8.5 No behaviour change: `make lint`, `make test` and `make e2e` pass, with only style-bound selectors updated. The slider drag still makes 0 requests and 0 long tasks with no React re-render of map data, and the keyboard path and skip links work. Check: a browser check on the PR preview at desktop and 390 px, with screenshots.

## Phase 9 — Interval re-plan, checkpoint visibility, calm-forecast note

**Key objective:** three small UX fixes the user asked for after phase 8, with no other behaviour change.

- [x] 9.1 Re-plan on interval change: once a trip is shown, picking another checkpoint interval re-plans as if Plan routes were pressed, with the current form values and the usual loading state. If the form is invalid it shows the usual errors and sends nothing. With no trip shown it sends nothing. A newer request supersedes an older one, so a stale response never replaces a newer plan. Check: Vitest for each case, and the e2e flow still passes.
- [x] 9.2 Checkpoints stay visible next to rest stops: a checkpoint within about a mile of a rest-stop marker stays visible and clickable at the fitted zoom. The rest stop stays visible and keyboard-reachable, and the truck markers stay on top. Check: a test, and a browser check on the I-80 example's mile-525 checkpoint next to the mile-524 break.
- [x] 9.3 Calm-forecast note: when every route's checked miles are all Low (no Unknown miles), the route panel shows a short note that the forecast is calm at every checkpoint ETA, so the routes are ranked by trip time. It is hidden whenever any route has a non-Low or Unknown mile. Check: Vitest for show and hide.
- [x] 9.5 Walkthrough fits the user's 6 min limit: rewrite `docs/walkthrough.md` to a timed outline of at most 5:45, weighted like the grading, covering the phase 8 look and 9.1–9.3. It tells the user to re-plan just before recording, since calm weather gives all-Low checkpoints, and names a departure that shows real risk. Check: the slots add up to 5:45 or less, and every claim matches the code and README.
- [x] 9.4 PR preview browser check at desktop and 390 px: 9.1–9.3 work, the slider still makes 0 requests and 0 long tasks, and the phase 8 look is unchanged.

## Phase 10 — Final review and plain-English docs

**Key objective:** the last PR: review the PR #9 fixes that merged without a re-review, and leave the repo with one short plain-English doc on what we built and how it works.

- [x] 10.1 Review the three PR #9 fix commits (heatmap Low alpha, zero-mile row colour, panel opacity) with the code-review process: two rule checks, two bug reviewers, and validation of each finding. Fix every validated finding on this branch, test-first. Check: findings and fixes recorded.
- [x] 10.2 `docs/how-it-works.md`: a plain-English walkthrough with worked examples (a trip from input to recommendation, checkpoints and ETAs with a rest break, each risk rule including a load rule, Unknown weather, ranking, heatmap and slider, the calm note and interval re-plan). No jargon or code. Check: every number and rule matches the code and README.
- [x] 10.3 Dropped per the user: the repo keeps one explanatory doc (`docs/how-it-works.md`), so `docs/decisions.md` and the older `docs/walkthrough.md` are removed, and the Loom cheat sheet stays local and untracked. Was: `docs/decisions.md`: each tool or approach used, the alternatives considered, and why they were left (routing, weather, map and tiles, frontend build, hosting, heatmap approach, and the main logic calls such as Unknown miles and truck weight). Check: matches the decisions made during the task and the code.
- [x] 10.4 The README links `docs/how-it-works.md`; the final PR gets the code-review plugin, CI and a preview sanity check, and is merged only after the user confirms.

## Verification

- `make test` and `make lint` pass, and CI is green on every phase PR; code-review findings are fixed and re-checked.
- Every risk threshold, load rule, schedule rule and ranking criterion is covered by an edge-case test. The shared golden cases pass in both Python and TypeScript.
- `make smoke` passes against live TomTom and Open-Meteo.
- The Playwright end-to-end test passes.
- Browser checks (local, then hosted): 3 routes or a notice; checkpoints with ETA, level and reason; rest stops; recommended route and reason; risk strips; truck markers following the slider; heatmap slider smooth with no network calls.

## Constraints

- Stack and services as listed in Context. Everything costs $0 with no card: no paid tiers, no services that need a card.
- `TOMTOM_API_KEY` stays server-side (a git-ignored `.env` locally, a Vercel env var when hosted). The browser never calls TomTom.
- TomTom responses are cached only as far as its terms allow (see 3.1).
- Open-Meteo: the server fetches checkpoint weather and the browser fetches heatmap weather. The Django cache is per instance, with no shared store.
- Unit and API tests never call external services; they use recorded fixtures or mocks.
- Imperial units throughout (mi, mph, in/hr, lb), converted at provider boundaries. Times are stored in UTC and shown in the browser's timezone.
- Threshold edges: wind <25 Low, 25–<35 Moderate, 35–<45 High, 45–<55 Severe, ≥55 No Travel. Rain <0.10, 0.10–<0.25, 0.25–<0.50, 0.50–1.00 Severe, >1.00 No Travel. Snow <0.5, 0.5–<1.0, 1.0–<2.0, 2.0–3.0 Severe, >3.0 No Travel.
- Wind risk uses sustained speed; gusts are shown but not classified.
- Load rules: ≥55 mph is No Travel for any load; 45–<55 mph with >30,000 lb is No Travel; 35–<45 mph with >40,000 lb is Severe.
- Risk rules use the load alone. TomTom `vehicleWeight` is the load plus an assumed empty truck of 35,000 lb (tractor + 53-ft trailer). Load is validated to 0–45,000 lb, so the total stays within the 80,000 lb federal limit.
- Each segment between consecutive checkpoints counts at the worse level of its two ends. Average risk is mile-weighted, with Low=0 … No Travel=4. Unknown miles are left out of the average and shown separately; they never count as Low.
- Ranking order: fewest No Travel miles, then fewest Severe miles, fewest High miles, lowest average risk, shortest total trip time. Routes with any Unknown miles rank after every fully checked route and use the same order among themselves. If every route has Unknown miles, the recommendation carries an incomplete-weather warning.
- The interval (10/25/50 mi) is chosen by the user. ETAs are TomTom truck driving times plus the phase 2 rest breaks. Departure is limited to now through 7 days ahead.
- Heatmap hour 0 is the departure hour. The heatmap uses the same rules and load as the checkpoints, on an evenly spaced grid so its colour reflects risk, not how dense the points are.
- OpenFreeMap/OSM, TomTom and Open-Meteo (CC BY 4.0) attribution is shown on the map.
- Correctness and clarity over extra features: build nothing beyond this file. Phase 8 changes styling and layout only: no new features, no paid fonts or services. Phase 9 covers only its three items.
- Each phase runs on its own branch, with a PR, code review and squash-merge, per the repo's CLAUDE.md. With Vercel's Git integration, a pushed branch gets a preview deploy and a merge into `release` deploys production, so confirm with the user before each merge.

## Results

- 2026-12-16 · 1.1–1.5 · opus: Makefile, Django 6.1 + DRF in `backend/` (pip/venv, ruff, pytest-django; env read from root `.env`), Vite 8 + React 19 + TS 6.0.3 in `frontend/` (Vitest, ESLint, Prettier), CI workflow; help/setup/lint/test/build pass. Left for phase 7: require `DJANGO_SECRET_KEY` and `DJANGO_ALLOWED_HOSTS` in production; `make dev` leaves Vite running if Django fails.
- 2026-12-16 · 2.1–2.6 · opus: pure `backend/domain/` (risk, schedule, scoring, ranking) with 125 tests; 44 golden cases in `shared/risk-golden-cases.json`. Calls: ties go to wind, then rain, then snow; a segment with one Unknown end takes the known level unless that level is Low; ranking compares at display precision. Open: level labels and scores aren't in the rules table yet (serve them in 3.6).
- 2026-12-16 · 2.6 · opus: per the user's decision, routes with any Unknown miles rank after fully checked ones; `Ranking.incomplete_weather` is set, with a warning in the reason, when every route has Unknown miles (133 backend tests).
- 2026-12-16 · 3.1–3.7 · opus: TomTom terms allow drawing on the OSM basemap with TomTom attribution; routing responses are no-cache, so no TomTom caching, and Open-Meteo is cached 1 h. Built `providers/` (TomTom Routing v1 truck + typeahead search; Open-Meteo), `trips/` planner with detour fallback, and `api/` endpoints. 303 backend tests; live `make smoke` Chicago→Denver returns 3 routes (1006/1213/1338 mi) in 5 s. Calls: departure up to 15 min in the past; load 0–80,000 lb; each ETA uses the hour ending at or after it. Per the user: `vehicleWeight` = load + 35,000 lb empty truck (`domain/truck.py`), load capped at 45,000 lb; risk uses the load alone (306 tests).
- 2026-12-16 · 4.1 · opus: pure `domain/corridor.py` grid in the plan response as `corridor_grid`. Spacing is max(5 mi, longest route/50), widened until ≤150 points; points kept within one spacing of a route; row columns aren't aligned. Live Chicago→Denver: 150 pts at 42.8 mi. 322 backend tests.
- 2026-12-16 · 4.2–4.3 · opus: `frontend/src/risk/` classifier from `/api/risk-rules` matches all 44 golden cases (half-even rounding in reasons); `frontend/src/heatmap/` fetches Open-Meteo in 50-point parallel batches. Frame 0 is the hour ending at or after departure; any failed batch makes the whole heatmap unavailable; 10 s timeout. 113 frontend tests. Open (low): an abort after all batches resolve returns data instead of rejecting.
- 2026-12-16 · 5.1–5.3 · opus: `frontend/src/` api client, trip form (debounced suggest, examples that plan right away departing at the next full hour, health warm-up), lazy MapLibre map (GeoJSON routes and checkpoints, popups, rest stops, legend), route panel with risk strips; one risk colour scale in `risk/scale.ts`; interstate-sign look. 213 frontend tests; live trips render with no console errors. Calls: routes are named by rank; only the selected route's checkpoints show. Open: no message if the basemap fails; checkpoints can't be reached by keyboard; mobile width unchecked.
- 2026-12-16 · 5.4 · sonnet: browser check passes for every 5.1–5.3 item on Chicago→Denver (all Low; ranked by trip time, 24h31 incl. rest) and I-80 SLC→Cheyenne (I-80 route Severe at mi 350, "Wind 39 mph + 42,000 lb → Severe"; all-Low route recommended). No console errors. UX left for phase 6: a popup can cover nearby checkpoints; `/api/health` fires twice in dev (StrictMode).
- 2026-12-16 · 6.1–6.5 (impl) · opus: heatmap (`map/HeatmapLayer.tsx`, radius 1.5 grid spacings) and forecast slider (`forecast/`, rAF clock store; only the bar re-renders; `setPaintProperty` per hour change); truck markers (`map/truckTrack.ts`); Playwright e2e (`make e2e`, CI); popup corner anchoring and basemap-failure fallback. 296 frontend tests, 4 e2e; prod-build drag: 0 long tasks, 0 requests. Calls: 15-min slider steps, arrow keys 1 h, heatmap hidden from zoom 13. Open (low): duplicated hour helpers; route-by-rank naming repeated.
- 2026-12-17 · 6.3–6.4 checks · sonnet + opus: browser check passed (0 requests and 0 long tasks during drags; trucks hold through rests; keyboard and labels OK; popup fix OK). Fixed its findings: 390 px sideways overflow (route stats in a 2×2 column), slider sticky on phones, skip links with the slider before the map in Tab order, heatmap edge padding drawn only, copying the nearest point's levels (no extra fetches). 303 Vitest, 7 e2e.
- 2026-12-17 · 7.1, 7.2, 7.5 · opus: `vercel.json` with Vercel Services (Beta): `web` is the Vite build, `api` is Django as one Python function, `/api/(.*)` is rewritten to it. Backend config moved to `pytest.toml`/`ruff.toml` so Vercel doesn't pip-install `pyproject.toml`. Production/preview force DEBUG off and require `DJANGO_SECRET_KEY`; `*.vercel.app` is allowed. `make prod-local` and `vercel dev --local` ran a live I-80 trip (plan about 4.7 s). README with a Mermaid diagram, and `docs/walkthrough.md`. 330 pytest, 303 Vitest, 7 e2e. Unconfirmed until the first deploy: Python 3.13 via the `.python-version` link.
- 2026-12-17 · 7.3–7.4 (1st run) · sonnet: production (https://weather-truck-routing-rho.vercel.app/) loads with attribution and DEBUG off (plain 404), health about 0.4 s warm; every TomTom call (suggest, plan) returns 502 "TomTom is unavailable", so trips, heatmap, 390 px and cold-start checks were not run. The 502 hides TomTom's real status and nothing is logged, so the cause can't be seen from Vercel logs.
- 2026-12-17 · 7.3 fix · opus: `api/views.py` `_trouble` logs each provider failure to stderr (`api` logger: error for TomTom/config, warning for no route/refused), and `providers/tomtom.py` adds TomTom's own error text (key and URLs redacted, 200 chars max), e.g. `ERROR api.views: ProviderError: TomTom answered HTTP 403: …`. `api/providers.py` strips the key, and a blank key counts as not configured. A local `make smoke` with the `.env` key passes (haiku), so the production 502 points at the Vercel env value. 350 pytest.
- 2026-12-17 · phase 8 added · main: per the user, a styling-and-layout-only UI refresh in a dark dispatch-console look.
- 2026-12-17 · 7.3 diagnosis · sonnet + main: Vercel dashboard (read-only): the PR #8 preview failed at the Django settings read because `DJANGO_SECRET_KEY` and `TOMTOM_API_KEY` are scoped to Production only; Python 3.13 is confirmed in the build. The user corrected the production `TOMTOM_API_KEY` and redeployed, and `/api/places/suggest` now returns 200 (about 1.1 s).
- 2026-12-17 · 7.3 PR #8 preview · sonnet: with the variables also on Preview, the preview builds and passes: health 200, TomTom suggest 200, I-80 example plans 3 routes, heatmap and slider work, no console errors.
- 2026-12-17 · 7.3–7.4 · sonnet: production passes every check: Chicago→Denver and I-80 plan 3 routes with reasons, checkpoints, rest stops and risk strips; slider drag 0 requests; 3 Open-Meteo batches (50/50/48); no TomTom host or key in the browser; 390 px (same-origin iframe, as `resize_window` did not shrink the viewport) has no sideways scroll and a sticky dock; DEBUG off. Cold start: health 0.6–0.9 s warm, 1.7 s after 20 min idle; plan about 5.5 s either way (TomTom and Open-Meteo), so no Alwaysdata question. The page also loads Google Fonts (dropped in 8.1). URL and timings added to the README and walkthrough.
- 2026-12-17 · 8.1–8.4 (+8.5 local) · opus: dark dispatch console: night-blue glass panels over OpenFreeMap Dark (labels brightened), self-hosted Archivo variable (no font CDN), radar-order risk palette (green, yellow, orange, red, violet No Travel) with AA contrast throughout (chips 5.0–14.9) and better deuteranopia and protanopia separation; floating trip sheet, bottom forecast dock, `fitPadding` keeps fits and popups clear of the panels. 350 pytest, 311 Vitest, 7 e2e; slider sweep 0 requests, 0 long tasks. Open (low): the phone forecast bar still pushes the form down when a plan arrives; the legend corner isn't in the fit padding.
- 2026-12-17 · 8.5 · sonnet + main: PR #9 code review found no issues; the preview check passes all 8 items (dark basemap, no font CDN, I-80 plan, heatmap at 0/24/48 h, slider 0 requests and 0 long tasks, keyboard, 390 px, reduced motion by inspection). Open (low, unchanged from before phase 8): the phone forecast bar pushes the form down; popups stay open while the slider moves.
- 2026-12-17 · 8.1/8.3 fixes · opus: heatmap Low alpha 0.2 → 0.4 so calm corridors read as a green band; zero-mile rows on `--text-2`; `--panel` 88% → 95% opacity so every panel text passes AA over the brightest heatmap (worst `--text-3` 4.58, control borders 3.24). 312 Vitest, 7 e2e; slider still 0 requests and 0 long tasks.
- 2026-12-17 · 8 post-deploy · sonnet: production after the PR #9 merge passes (dark UI, attribution, only same-origin, OpenFreeMap and Open-Meteo hosts, self-hosted font, I-80 plan, green Low band at 0 h, slider 0 requests, typeahead).
- 2026-12-17 · all-green report · sonnet: not a bug. The examples' peak was 27 mph wind and 0.24 in/hr rain at the ETAs, so the recommended routes are all Low; the two Moderate checkpoints on other routes render yellow. Demo windows: Seattle→Boise departing 2026-12-18 17:00Z shows High (Snoqualmie snow 1.24 in/hr); SLC→Cheyenne at 18:00Z shows Moderate. No Severe or No Travel in the 7-day forecast. Found: a rest-stop marker hides a checkpoint about 1 mi away (9.2).
- 2026-12-17 · phase 9 added · main: per the user, re-plan on interval change, checkpoints visible next to rest stops, and a calm-forecast note.
- 2026-12-17 · 9.1–9.3 · opus: interval change re-plans while a trip is ready or loading (TripForm `replanOnInterval`; the existing abort-and-ignore drops stale answers); rest stops hang below the road on a 14 px stem that passes clicks through, so checkpoints stay visible and clickable and trucks stay on top; calm-forecast note in RoutePanel when every segment is Low. 350 pytest, 324 Vitest, 7 e2e; local browser check passes. Open (low): arrow-keying across intervals sends a plan per step (older ones aborted); a resting truck covers a nearby checkpoint. Seen once: the first local I-80 plan had Unknown weather on every route, and identical plans after it were fine.
- 2026-12-17 · 9.5 added · main: per the user, the Loom must not exceed 6 min.
- 2026-12-17 · 9.5 · opus: walkthrough rewritten to 5:45 (0:30 intro, 1:45 risky trip, 1:15 heatmap and slider, 0:30 phone and keyboard, 1:00 code, 0:45 hosting and docs). Seattle→Boise 2026-12-18 17:00Z still shows High on production; both demo windows recommend the longest route, because High miles tie and the lower average wins. README test counts updated to 350 and 324.
- 2026-12-17 · 9.4 · sonnet + main: PR #10 code review found no issues; the walkthrough's interval step now picks an interval different from the trip's. The preview check passes: an interval change re-plans once with the new `interval_mi` (none with no trip; 25 then 50 ends on 50); the checkpoint beside the mile-530 rest badge stays clickable, the badge is Tab-reachable with a focus ring, and the truck sits on top; the calm note shows on an all-Low Seattle→Boise and hides on the 12-18 17:00Z High run; slider 0 requests and 0 long tasks; no TomTom or font CDN; 390 px OK. Open (low): a rest-stop popup opening downward can cover its badge.
- 2026-12-17 · 9 post-deploy · sonnet: production after the PR #10 merge passes (Seattle→Boise all Low with the calm note; 10→25 mi re-plans with one request; Mile 615 rest badge and Mile 625 checkpoint both open; slider 0 requests; only same-origin, OpenFreeMap and Open-Meteo hosts).
- 2026-12-17 · review gap · main: PRs #1–#10 all had the code-review plugin before merging, but commits added after review on #8 (docs), #9 (three styling fixes) and #10 (docs) were not re-reviewed. Phase 10 reviews the #9 fixes. From now on, any code change after a review gets the review re-run.
- 2026-12-17 · phase 10 added · main: per the user, the last PR: review the PR #9 fixes, add plain-English how-it-works and decisions docs, and record the remaining task changes.
- 2026-12-17 · 10.1 · sonnet + opus: the three PR #9 fix commits (9cb18ed, 1ce9f0c, 7f77c58) were reviewed with two rule checks and two bug reviewers, and no issues were found: the heatmap ramp still rises, Unknown stays invisible, the new test fails on regression, and nothing else depended on 88% panel opacity. No fixes needed.
- 2026-12-17 · 10.2 · opus: `docs/how-it-works.md`, about 1,800 words in 9 sections with worked examples from live runs (Chicago→Denver at about 24 h 20 min with a break at mile 576 and a 10 h rest at mile 800; I-80 39 mph + 42,000 lb → Severe; Seattle→Boise snow 1.24 in/hr → High, where the 22 h route wins on lower average). Today's second Chicago route was 1,165 mi, against 1,213 mi on 12-16.
- 2026-12-17 · 10.3 · opus: `docs/decisions.md`, a 14-row summary plus Chose / Other options / Why / Trade-off for routing, weather, map, build, backend, hosting, deploys, heatmap, logic calls, UI and testing, sourced from the transcript and the repo. Items not weighed are marked "not evaluated in depth"; no personal or account details. README links both docs.
- 2026-12-17 · 10.2–10.3 · opus + main: per the user, `docs/how-it-works.md` trimmed to about 960 words in 8 short sections (what we built, planning with the Chicago example, risk levels, load with the 42,000 → 77,000 lb and 45,000 lb max calculation, Unknown, ranking with the Seattle example, map and slider, limits). `docs/decisions.md` and `docs/walkthrough.md` removed; the README links only how-it-works. The user's Loom cheat sheet (`docs/loom-notes.md`) is kept local via `.git/info/exclude`. The first PR #11 review found two wording errors in `decisions.md`, now moot since the file is removed.
- 2026-12-17 · 10.4 · sonnet + opus + main: the re-run PR #11 review found no issues (rules, facts against the code, links, privacy); the Phase 10 objective line was updated to match. Per the user, PR #11 is the final PR and is squash-merged once CI passes.
