# Loom walkthrough outline (about 9 min)

Grading weights:

| Weight | Area                                           |
| ------ | ---------------------------------------------- |
| 40%    | Route, weather, risk and recommendation logic  |
| 40%    | UI, map and heatmap smoothness and performance |
| 15%    | Code quality                                   |
| 5%     | Docs and walkthrough                           |

Each section below lists what to click (**Do**) and what to say (**Say**).

## Before recording

- **Hosted app.** Open https://weather-truck-routing-rho.vercel.app/ at a 1440 px wide window, 100% zoom. Load it once so the
  function is warm.
- **Tabs.** Keep the GitHub repo, the README and DevTools ready in other tabs. In DevTools, open the
  Network tab filtered to Fetch/XHR, and the Performance panel.
- **Check the weather.** Weather is live, so plan **Salt Lake City → Cheyenne** once and check that the
  I-80 route shows a coloured checkpoint.
  - If it's calm today, lead with **Seattle → Boise** (mountain passes) instead.
  - Explain the load rule from `shared/risk-golden-cases.json`. The phase 5 check recorded
    `Wind 39 mph + 42,000 lb → Severe` at mile 350 on I-80.

## 0:00–0:45 · What it is

**Do:** show the empty page.

**Say:**

- A driver enters origin, destination, departure, load weight and a checkpoint interval.
- The app compares up to 3 TomTom truck routes by the wind, rain and snow forecast at the hour the
  truck reaches each stretch of road. It recommends the safest route and explains why.
- Stack: React + MapLibre on Vercel's CDN, Django + DRF as a Vercel Python function. TomTom for routing,
  Open-Meteo for weather. All of it costs $0 with no card.

## 0:45–2:45 · Plan the windy I-80 trip (logic, 40%)

**Do:**

1. Click the example **Salt Lake City → Cheyenne** (Windy I-80, 42,000 lb).
2. Point at the 3 route cards and the **Recommended** badge with its reason.
3. Select the I-80 route card. Click its Severe (red) or High checkpoint to open the popup.
4. Point at the route card's risk strip and its miles per level.

**Say:**

- Checkpoints sit every 25 mi plus the destination. Each ETA is TomTom's truck driving time plus rest
  breaks.
- Each checkpoint uses the forecast hour that ends at or after its ETA.
- **The risk rules:**
  - The level is the worst of wind, rain and snow.
  - Wind is sustained speed; gusts are shown but not classified.
  - The load rules raise wind: over 40,000 lb at 35–45 mph is Severe, and over 30,000 lb at
    45–55 mph is No Travel.
  - The popup's reason names the deciding condition and whether a load rule raised it.
- **Load versus truck weight:** risk uses the cargo alone. TomTom gets the cargo plus a 35,000 lb empty
  truck, and the load is capped at 45,000 lb to stay within 80,000 lb gross.
- **Scoring:** a segment counts at the worse of its two ends. The average risk is mile-weighted,
  Low = 0 to No Travel = 4. Unknown miles never count as Low.
- **The ranking order:**
  1. fewest No Travel miles;
  2. fewest Severe miles;
  3. fewest High miles;
  4. lowest average risk;
  5. shortest total trip time.

  Routes with Unknown weather rank last. The reason names the criterion that decided.

## 2:45–3:45 · Rest stops on a long haul (logic)

**Do:**

1. Click **Chicago → Denver** (long haul, about 1,000 mi).
2. Point at the arrival time, then click the rest-stop marker (the pause icon) on the selected route.

**Say:**

- **Simplified hours-of-service:** a 30-min break after 8 h of driving. Driving stops at 11 h, or 14 h
  on duty, then 10 h off.
- The popup shows where the rest is and when it starts and ends.
- Later checkpoints' ETAs, and so their forecast hours, include the rests. That is why the total time
  is longer than the driving time.
- **Measured:** the live plan returned 3 routes (1,006, 1,213 and 1,338 mi) in about 5 s, with a
  150-point corridor grid.

## 3:45–5:45 · Heatmap and slider (UI and performance, 40%)

**Do:**

1. Drag the forecast slider slowly across 0–48 h. Watch the corridor heatmap change hour by hour and
   the trucks move.
2. Point out that a truck holds still during a rest.
3. Use the arrow keys (1 h) and Shift + arrow (15 min) on the slider.
4. In DevTools, show the Network panel while dragging: it stays empty. Optionally record a
   Performance trace of the drag.

**Say:**

- **The grid:** heatmap points form an evenly spaced grid along the corridor, at most 150 points. The
  colour therefore reflects risk, not how dense the points are.
- **Weather fetch:** the browser fetches 0–48 h of weather for those points in at most 3 Open-Meteo
  requests, after the routes are on screen. It classifies every point and hour with the same rules,
  served by `/api/risk-rules`.
- **What a slider step does:** each step changes only the heatmap layer's paint property and the truck
  markers. There are no network calls and no React re-renders of map data, and updates are throttled
  to animation frames.
- **Measured on the production build:** 0 network requests and 0 long tasks while dragging.
- Unknown weather shows as a gap. If Open-Meteo refuses, the page says "Heatmap temporarily
  unavailable" and the routes keep working.

## 5:45–6:30 · Responsive and accessible (UI)

**Do:**

1. Switch DevTools to a 390 px phone width: the form, route cards and sticky slider all fit.
2. Tab from the top of the page: the skip links reach the routes and the slider before the map.

**Say:**

- Fields are labelled, and the slider announces its time and hours after departure.
- Attribution for TomTom, Open-Meteo (CC BY 4.0) and OpenFreeMap/OpenStreetMap is on the map.

## 6:30–8:15 · Code quality (15%)

**Do:** show the repo tree, then open these:

- `backend/domain/risk.py`, the rules table;
- `shared/risk-golden-cases.json`;
- `.github/workflows/ci.yml`;
- the `Makefile` (`make help`).

**Say:**

- **Backend layers:**
  - `domain/` is pure logic: risk, schedule, scoring, ranking and corridor grid.
  - `providers/` holds the TomTom and Open-Meteo clients.
  - `trips/` is the planner.
  - `api/` holds the DRF endpoints.
- **One rules table** drives both classifiers. 44 golden cases run in pytest and in Vitest, so the
  server and browser always agree.
- **Tests:** 330 backend tests cover every threshold and weight edge, schedule rule and ranking
  criterion, with recorded provider fixtures and no network. There are 303 frontend tests, and 4
  Playwright end-to-end tests at laptop and phone widths.
- **CI:** GitHub Actions runs lint, tests and e2e on every PR. Each phase was its own PR with a code
  review before a squash-merge.
- **Server-side caching:** the TomTom key never leaves the server. Open-Meteo responses are cached
  1 h; TomTom's terms don't allow caching its results.

## 8:15–9:00 · Architecture, hosting and docs (5%)

**Do:** scroll the README: the Mermaid diagram, the rules section and "Hosting for $0". Show
`vercel.json`.

**Say:**

- **Hosting:** one Vercel project with two services. The CDN serves the React build, and `/api/*` is
  rewritten to Django.
- **Cold start:** the page calls `/api/health` on load to wake the function. Measured on production: the
  first call after 20 min idle took 1.7 s against 0.6–0.9 s warm, and a plan takes about 5.5 s,
  mostly TomTom and Open-Meteo.
- **Free-tier limits:**
  - Vercel Hobby and Open-Meteo's free API are non-commercial.
  - Open-Meteo limits per IP, so server-side checkpoint calls share Vercel's IPs. Throttled checkpoints
    show as Unknown with a notice.
  - TomTom's free tier has monthly quotas.
- **Limitations** are listed in the README:
  - simplified rest rules;
  - wind, rain and snow only;
  - a 48 h heatmap;
  - a per-instance cache.
