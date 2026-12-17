# Loom walkthrough outline (5:45, under the 6 min limit)

Grading weights:

| Weight | Area                                           |
| ------ | ---------------------------------------------- |
| 40%    | Route, weather, risk and recommendation logic  |
| 40%    | UI, map and heatmap smoothness and performance |
| 15%    | Code quality                                   |
| 5%     | Docs and walkthrough                           |

Each section lists what to click (**Do**) and what to say (**Say**). Each heading's end time is the
cue to move on; keep a timer in view.

## Before recording

- **Tabs.** Open https://weather-truck-routing-rho.vercel.app/ in a 1440 px wide window at 100% zoom,
  with DevTools in its own window: the Network panel filtered to Fetch/XHR, and the Performance panel.
  Keep the GitHub repo and the README in other tabs.
- **Weather is live.** On a calm day every checkpoint is Low, which is correct. The panel then shows
  "Calm forecast: every checkpoint is Low at the truck's ETA, so routes are ranked by trip time."
  Show that note in the logic section.
- **Re-plan just before recording** to find real risk. Click an example trip, change **Departure**,
  then press **Plan routes**. Demo windows found on 2026-12-17:
  - **Seattle → Boise** (Mountain passes, 30,000 lb, every 10 mi), departing 2026-12-18 17:00 UTC
    (22:00 on a GMT+5 clock): Snoqualmie snow 1.24 in/hr gives **High** at mile 50, and every route
    has 20 High miles. The recommended route also has a break and a 10 h off-duty rest.
  - **Salt Lake City → Cheyenne** (Windy I-80, 42,000 lb, every 25 mi), departing 2026-12-18
    18:00 UTC: **Moderate** wind near Cheyenne.
- **Forecasts shift.** After any plan, drag the slider across 0–48 h and look for an orange (High) or
  red (Severe) patch on a route. Set a departure (up to 7 days ahead) that brings the truck there at
  that hour. This works on any date: the heatmap shows where and when the risk is.
- Pick a trip whose selected route has a rest stop (its **Total** is longer than its **Driving**).
  Leave it on screen: the recording starts from it.

## 0:00–0:30 · What it is

**Do:** show the page with the demo trip in the form and on the map.

**Say:**

- A driver enters origin, destination, departure, load weight and how often to check the weather.
- The app compares up to 3 TomTom truck routes by the wind, rain and snow forecast at the hour the
  truck reaches each stretch of road. It recommends the safest and says why.
- React + MapLibre and Django + DRF on Vercel, with TomTom and Open-Meteo, all at $0 with no card.

## 0:30–2:15 · Plan a risky trip (logic, 40%)

**Do:**

1. Press **Plan routes** to plan it live (about 5 s).
2. On **Route 1**, point at the **Recommended** badge and its reason, the risk strip, the miles per
   level, **Average risk**, and **Driving** against **Total**.
3. Click a coloured checkpoint (orange is High) to open its popup: ETA, wind, gust, rain, snow,
   level, reason. Only the selected route's checkpoints show; pick another card if Route 1 has none.
4. Under **Check the weather every**, pick a different interval (**25 mi** if the trip uses 10 mi, otherwise **10 mi**). The trip re-plans by itself.
5. On a calm day, point at the "Calm forecast" note instead of step 3.

**Say:**

- While it plans: TomTom routes a truck weighing the load plus a 35,000 lb empty truck. Checkpoints
  sit every 10, 25 or 50 mi plus the destination.
- Each ETA is TomTom's truck driving time plus rest breaks: 30 min after 8 h of driving, and 10 h off
  after 11 h of driving or 14 h on duty. Total minus Driving is that rest. Each checkpoint uses the
  forecast hour that ends at or after its ETA.
- The level is the worst of sustained wind, rain and snow; gusts are shown but not classified. The
  reason names the deciding reading.
- Load rules raise wind: over 40,000 lb at 35–<45 mph is Severe, over 30,000 lb at 45–<55 mph is No
  Travel. The reason then names the load, e.g. `Wind 38 mph + 42,000 lb → Severe`.
- Each segment counts at the worse of its two ends. Routes rank by fewest No Travel, then Severe, then
  High miles, then the lowest mile-weighted average risk, then the shortest trip. Routes with Unknown
  weather rank last. The reason names the criterion that decided.
- The interval change re-plans with the current form, and a newer plan always wins.
- When every checkpoint is Low, the panel says so, and the routes are ranked by trip time.

## 2:15–3:30 · Heatmap and slider (UI and performance, 40%)

**Do:**

1. Drag **Weather and trucks at** slowly across 0–48 h. The heatmap changes hour by hour, and a
   truck moves along each route.
2. Drag through a rest: that route's truck holds still until the rest ends.
3. Clear the Network panel and drag: it stays empty. Record a short drag in the Performance panel:
   no long tasks.
4. Click a rest stop's pause badge (**Where**, **Starts**, **Ends**), then the checkpoint beside it.

**Say:**

- The heatmap is an evenly spaced grid along the corridor, at most 150 points, so its colour shows
  risk, not how dense the points are.
- After the routes render, the browser fetches 0–48 h for those points from Open-Meteo in at most 3
  requests. It classifies every point and hour with the same rules, served by `/api/risk-rules`.
- A slider step changes only the heatmap's paint property and the truck positions, once per animation
  frame. There are no network calls and no React re-renders of map data.
- Measured on production: 0 requests and 0 long tasks while dragging.
- Rest badges hang below the road on a stem, so a checkpoint beside one stays visible and clickable,
  and the trucks stay on top.

## 3:30–4:00 · Phone layout and keyboard

**Do:**

1. Switch DevTools to a 390 px phone width: the form, route cards and sticky forecast dock fit with
   no sideways scroll. Switch back.
2. Press Tab from the top of the page: **Skip to routes** and **Skip to forecast time** come first.
   On the slider, the arrow keys move 1 h.

**Say:** every field is labelled, and the slider announces its time and how long after departure it
is.

## 4:00–5:00 · Code quality (15%)

**Do:** on GitHub, open `backend/domain/`, then `backend/domain/risk.py` (`RISK_RULES`),
`shared/risk-golden-cases.json` and `.github/workflows/ci.yml`.

**Say:**

- Domain first: `domain/` holds the pure rules, with no I/O. `providers/` wraps TomTom and
  Open-Meteo, `trips/` plans, and `api/` serves.
- One rules table drives both classifiers. 44 shared golden cases run in pytest and Vitest, so the
  server and the heatmap agree.
- Built test-first: 350 pytest and 324 Vitest tests cover every threshold and weight edge, schedule
  rule and ranking criterion, with no network. 4 Playwright tests (7 runs) drive the production build
  at laptop and phone widths.
- CI runs lint, tests and e2e on every PR. Each phase was its own reviewed, squash-merged PR.
- Provider errors are logged on the server with the key and URLs redacted; the browser never sees
  the key.

## 5:00–5:45 · Architecture, hosting and docs (5%)

**Do:** scroll the README's Mermaid diagram and "Hosting for $0", then show `vercel.json`.

**Say:**

- One Vercel project, two services: the CDN serves the React build, and `/api/*` goes to Django as
  one Python function on the same origin.
- The page calls `/api/health` on load to wake it. Measured on production: 1.7 s after 20 min idle
  against 0.6–0.9 s warm. A plan takes about 5.5 s either way, mostly TomTom and Open-Meteo.
- $0 with no card on free tiers: Vercel Hobby and Open-Meteo are non-commercial, and TomTom has
  monthly quotas.
- The README covers setup, make targets, every rule and the choices where the spec was open, the API
  and the limitations.
