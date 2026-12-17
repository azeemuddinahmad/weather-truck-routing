# Weather-aware truck routing

Recommends the safest truck route between two US places by weather, load weight and travel time.

A driver enters an origin, a destination, a departure time and the load weight. The app:

1. Fetches up to 3 truck routes from TomTom.
2. Places checkpoints every 10, 25 or 50 miles along each route and works out when the truck reaches
   each one, rest breaks included.
3. Classifies each checkpoint's wind, rain and snow forecast for that hour into a risk level.
4. Recommends a route and says why.

The map shows the routes, checkpoints, rest stops and a weather heatmap of the corridor. A 0–48 h
forecast slider moves the heatmap and a truck on each route.

Stack: Django 6.1 + Django REST Framework (`backend/`), React 19 + Vite + TypeScript (`frontend/`),
MapLibre GL through `react-map-gl/maplibre` on OpenFreeMap tiles. It is hosted on Vercel Hobby as one
project: the built React app on the CDN and Django as a Python function.

**Live app:** https://weather-truck-routing-rho.vercel.app/

New to the project? Read [How it works](docs/how-it-works.md) for a plain-English tour with examples, and
[Decisions](docs/decisions.md) for what we chose, the alternatives and why.

## Quick start

Requires Python 3.13 (`.python-version`), Node 26 (`.nvmrc`), `make` and a free
[TomTom API key](https://developer.tomtom.com/) (no card needed).

```sh
cp .env.example .env   # then set TOMTOM_API_KEY
make setup             # backend venv in backend/.venv, frontend node_modules, Playwright's Chromium
make dev               # http://localhost:5173, with /api proxied to Django on :8000
```

Then pick an example trip: it plans at once, departing at the next full hour. **Salt Lake City →
Cheyenne** follows windy I-80 with a 42,000 lb load.

### Make targets

| Target            | What it does                                                                            |
| ----------------- | --------------------------------------------------------------------------------------- |
| `make help`       | Lists every target (the default)                                                        |
| `make setup`      | Installs backend (venv + pip) and frontend (npm ci, Playwright's Chromium) dependencies |
| `make dev`        | Runs Django (:8000) and Vite (:5173) together; also `dev-backend`, `dev-frontend`       |
| `make test`       | Backend pytest and frontend Vitest                                                      |
| `make e2e`        | Playwright on the production build, with the API and Open-Meteo mocked                  |
| `make lint`       | Ruff check and format check; ESLint, Prettier check and `tsc`                           |
| `make format`     | Auto-fixes lint and formatting in both apps                                             |
| `make build`      | Django system checks, then the frontend build into `frontend/dist`                      |
| `make smoke`      | Plans a live Chicago, IL → Denver, CO trip with TomTom and Open-Meteo                   |
| `make prod-local` | Builds, then serves `frontend/dist` and Django with the deployed settings on :4173      |
| `make deploy`     | `vercel deploy --prod` from the working copy (needs `vercel login`)                     |

### Environment variables

All of them are listed in [`.env.example`](.env.example). Locally they come from `.env`; on Vercel,
set them under Project Settings → Environment Variables.

| Variable               | Local                                      | Vercel                                                                         |
| ---------------------- | ------------------------------------------ | ------------------------------------------------------------------------------ |
| `TOMTOM_API_KEY`       | Required for routing and suggestions       | Required                                                                       |
| `DJANGO_SECRET_KEY`    | Optional; a fixed dev key is used if unset | **Required**: the function refuses to start without it                         |
| `DJANGO_DEBUG`         | `true` in `.env.example`                   | Ignored: deployments always run with DEBUG off                                 |
| `DJANGO_ALLOWED_HOSTS` | Default `localhost,127.0.0.1`              | Optional; `*.vercel.app` is always allowed, so set it only for a custom domain |

Deployed settings switch on when Vercel's `VERCEL_ENV` is `production` or `preview`. `make prod-local`
sets it to `production` locally.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI["React app<br/>form · map · route panel · slider"]
    HM["Heatmap data layer<br/>TypeScript risk classifier"]
  end
  subgraph Vercel["Vercel project (Hobby)"]
    CDN[("CDN<br/>frontend/dist")]
    API["Django + DRF<br/>Python function"]
  end
  TT["TomTom<br/>truck routing · place search"]
  OM["Open-Meteo<br/>hourly forecast"]
  OFM["OpenFreeMap<br/>basemap tiles"]

  UI -->|"GET /"| CDN
  UI -->|"/api/health · /api/places/suggest · POST /api/trips/plan"| API
  HM -->|"GET /api/risk-rules"| API
  API -->|"routes and suggestions (key stays server-side)"| TT
  API -->|"checkpoint weather"| OM
  HM -->|"corridor grid weather, 0–48 h"| OM
  UI -->|"style, tiles"| OFM
```

`vercel.json` defines two services. `web` is the Vite build of `frontend/`. `api` is the Django app in
`backend/`, found through `manage.py` and `WSGI_APPLICATION`. A rewrite sends `/api/*` to `api` with the
path unchanged, and everything else goes to `web`. The browser reaches our API on its own origin, so
there is no CORS setup. It calls only Open-Meteo (heatmap) and OpenFreeMap (tiles) directly, and both allow it.

### Data flow

1. **Page load.** The CDN serves the build. The app calls `GET /api/health` once so a cold function
   starts while the driver fills in the form.
2. **Typing a place.** `GET /api/places/suggest` (debounced 250 ms, at least 2 characters) runs a
   TomTom Places typeahead search limited to the US.
3. **Planning.** `POST /api/trips/plan` runs entirely on the server:
   1. TomTom truck routing with 2 alternatives, plus detours if fewer than 3 distinct routes come back.
   2. Checkpoints along each route, each with an ETA from the driving schedule.
   3. Open-Meteo hourly forecasts for every checkpoint's ETA hour.
   4. Risk per checkpoint, then route scores, the ranking and the corridor grid.

   The server snaps checkpoint coordinates to a 0.1° lattice and de-duplicates them. It sends them to
   Open-Meteo in batches of 50 locations, up to 4 requests at a time, and caches the results for 1 h
   in each function instance's memory.

4. **Heatmap.** Once the routes have rendered, the browser fetches `GET /api/risk-rules` (once per
   session). It then asks Open-Meteo for hours 0–48 from departure at every corridor grid point: at most
   150 points, so at most 3 parallel requests. It classifies every point and hour with the same rules
   and load as the checkpoints, and keeps 49 levels per point.
5. **Slider.** Dragging changes only the heatmap layer's `heatmap-weight` paint property and the truck
   markers' positions. Updates are throttled to animation frames, with no network calls and no React
   re-render of the map data.

The checkpoint weather comes from the server; the heatmap weather comes from the browser, on the
user's own IP. Both use the same rules table: Python reads it directly, and the browser fetches it
from `/api/risk-rules`. A shared golden-cases file (`shared/risk-golden-cases.json`, 44 cases) checks
that both classifiers agree.

## Risk, schedule and ranking rules

The rules follow the assessment spec. Where the spec left something open, the choice made here is
stated next to the rule. The domain logic is pure Python in `backend/domain/`.

### Checkpoint risk

Wind is the **sustained** 10 m wind speed (`wind_speed_10m`). Gusts appear in the checkpoint popup but
are never classified. Rain is `rain + showers`, and snow is `snowfall`, both per hour.

| Level     | Wind (mph) | Rain (in/hr)  | Snow (in/hr) |
| --------- | ---------- | ------------- | ------------ |
| Low       | < 25       | < 0.10        | < 0.5        |
| Moderate  | 25 – < 35  | 0.10 – < 0.25 | 0.5 – < 1.0  |
| High      | 35 – < 45  | 0.25 – < 0.50 | 1.0 – < 2.0  |
| Severe    | 45 – < 55  | 0.50 – 1.00   | 2.0 – 3.0    |
| No Travel | ≥ 55       | > 1.00        | > 3.0        |

**Load rules.** These raise the wind level. Load means the cargo alone, not the gross weight.

- ≥ 55 mph is No Travel for any load (from the table).
- 45 – < 55 mph with a load **over** 30,000 lb is No Travel.
- 35 – < 45 mph with a load **over** 40,000 lb is Severe.

A rule needs a load strictly over its limit. At exactly 30,000 lb, 45 – < 55 mph stays Severe. At
exactly 40,000 lb, 35 – < 45 mph stays High, but 45 – < 55 mph is still No Travel.

**Combining.**

- A checkpoint's level is the worst of wind (after the load rules), rain and snow. Ties go to wind,
  then rain, then snow.
- The reason names the deciding condition and its reading, and says when a load rule raised it, e.g.
  `Wind 38 mph + 42,000 lb → Severe`.
- If any of the three readings is missing, the checkpoint is **Unknown**, with the reason
  `Forecast unavailable → Unknown`. This holds even if another reading alone would be No Travel.
- Scores run Low = 0, Moderate = 1, High = 2, Severe = 3, No Travel = 4. Unknown has no score.

**Truck weight.**

- TomTom's `vehicleWeight` is the load plus an assumed empty truck of **35,000 lb** (tractor plus an
  empty 53-ft trailer), sent in kg with `vehicleCommercial=true`.
- The load is validated to 0–45,000 lb, so the gross stays within the 80,000 lb federal limit.

### Driving schedule

These are simplified hours-of-service rules. The driver comes on duty at departure.

- A **30-min break** after 8 h of driving.
- Driving stops at **11 h** of driving, or **14 h** after coming on duty (breaks count toward the 14 h).
  Then the driver takes **10 h off duty**.
- If the 8 h and 11 h limits fall together, only the off-duty rest is taken. Any rest restarts the
  8 h clock. No rest is added after arriving.
- A trip ending exactly at a limit takes no rest for it. For example, exactly 8 h of driving has no
  break.

With these numbers the 14 h window never binds: a shift is 8 h of driving, a 30-min break, then 3 h.
Rest stops come back with their start, end and mile marker. Mile markers are interpolated along the
route by driving time.

### Checkpoints and ETAs

- Checkpoints sit at mile 0, then every 10, 25 or 50 road miles (the driver's choice; the default is
  25), plus the destination. A short final segment is kept: at a 25 mi interval, a 51 mi route gives
  0, 25, 50 and 51.
- ETA = departure + TomTom truck driving time to that mile + every rest that started earlier.
  Driving times are built from TomTom's per-instruction travel times.
- **Hour mapping:** each ETA uses the forecast hour that ends at or after it. Open-Meteo labels hourly
  values by the hour's end, so 14:20 uses the 15:00 value and 15:00 uses 15:00. The heatmap's hour 0
  is picked the same way from the departure time.
- **Departure window:** from 15 min in the past (a grace period, so a slow form fill still plans) to
  7 days ahead. A departure in the past or less than 1 min ahead is sent to TomTom as
  `departAt=now`; ETAs still count from the entered departure.

### Route scores

- Each segment between consecutive checkpoints counts at the **worse** of its two ends.
- If one end is Unknown, the segment takes the known level, unless that level is Low; then the
  segment is Unknown. Unknown never turns into Low, and it never hides a worse known end.
- A route gets miles at each level, Unknown miles (reported separately) and a mile-weighted average
  risk. The average leaves Unknown miles out and is empty when no mile was checked.
- Total trip time is driving plus every rest.

### Ranking

Routes are sorted by, in order:

1. any Unknown miles: routes with Unknown miles rank after every fully checked route, and use the
   same order among themselves;
2. fewest No Travel miles;
3. fewest Severe miles;
4. fewest High miles;
5. lowest average risk;
6. shortest total trip time.

Comparisons use display precision:

- Miles are rounded **up** to 0.1 mi, so any hazard counts.
- The average is compared at 2 decimals.
- Trip time is compared in whole minutes.

A full tie keeps TomTom's order. The recommendation's reason names the first criterion that separates
the winner from the runner-up, e.g. `Fewest Severe miles: 0.0 mi vs 50.0 mi`. When every route has Unknown
miles, the reason ends with an incomplete-weather warning and the panel shows a callout.

### Alternatives

- TomTom is asked for 2 alternatives.
- **Near-duplicates are dropped.** Two routes are near-duplicates when ≥ 90% of each one's points, sampled every
  0.5 mi, lie within about 1–2 mi of the other's (the same or a neighbouring 0.015° cell).
- **Detours fill any gap.** If fewer than 3 distinct routes remain, the app routes via waypoints offset
  either side of the first route's midpoint: first by 15%, then by 30% of the straight-line trip length.
- If 3 still can't be found, the response returns what it has, with a notice.

### Corridor grid and heatmap

- **Grid.** An evenly spaced lattice covers the corridor:
  - Spacing is max(5 mi, longest route ÷ 50), widened until there are at most 150 points.
  - A point is kept if it lies within one spacing of any route.
  - Even spacing means the heatmap's colour shows risk, not how dense the points are.
- **Heatmap.**
  - Each point's weight is its level for the slider's hour.
  - The kernel radius is 1.5 grid spacings.
  - Unknown shows as a gap.
  - The browser adds a ring of empty lattice points within 1.5 spacings of the grid. Each copies its
    nearest grid point's levels and has no forecast of its own, so the corridor's edge doesn't fade.
  - The layer sits under the routes and hides from zoom 13.
  - If any Open-Meteo request is refused, fails or takes over 10 s, the whole heatmap shows
    "Heatmap temporarily unavailable" and the routes keep working.
- **Slider.** It moves in 15-min steps; arrow keys move 1 h.
- **Map.** Routes are named by rank (Route 1 is recommended). Only the selected route's checkpoints
  and rest stops are drawn. Times show in the browser's timezone; the API stores and returns UTC.

## API reference

Every endpoint is under `/api/`, has no trailing slash and returns JSON.

| Method and path                  | Purpose                                                                                                                  |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `GET /api/health`                | `{"status": "ok"}`; the page calls it on load as a warm-up                                                               |
| `GET /api/places/suggest?q=Chey` | Up to 5 US places: `{"results": [{"label", "lat", "lon"}]}`; `q` is 2–100 characters                                     |
| `GET /api/risk-rules`            | The rules table: `levels` (level, label, score), `conditions` (bands with threshold and inclusive edge) and `load_rules` |
| `POST /api/trips/plan`           | Plans a trip (below)                                                                                                     |

**`POST /api/trips/plan` request**

```json
{
  "origin": { "label": "Salt Lake City, UT", "lat": 40.7608, "lon": -111.891 },
  "destination": { "label": "Cheyenne, WY", "lat": 41.14, "lon": -104.8202 },
  "departure": "2026-12-18T15:00:00Z",
  "load_lb": 42000,
  "interval_mi": 25
}
```

`load_lb` must be 0–45,000 and `interval_mi` one of 10, 25 or 50. The departure must fall between
15 min ago and 7 days ahead; one without an offset is read as UTC. The origin and destination must be
at least 0.1 mi apart.

**Response.** Times are UTC ISO strings, distances are in miles, and levels are `low`, `moderate`,
`high`, `severe`, `no_travel` or `unknown`.

- `request`: the validated input, with the departure in UTC.
- `routes[]`: in search order, each with:
  - `index`, `distance_mi`, `driving_s`, `trip_s`, `departure`, `arrival`;
  - `geometry` as `[lon, lat]` pairs;
  - `checkpoints[]`: `mile`, `lat`, `lon`, `eta`, `weather` (`wind_mph`, `gust_mph`, `rain_in_hr`,
    `snow_in_hr`, or `null` when unavailable), `level`, `reason`, `load_rule_applied`;
  - `rest_stops[]`: `kind` (`break` or `off_duty`), `start`, `end`, `mile`, `lat`, `lon`;
  - `segments[]`;
  - `score`: `miles_by_level`, `unknown_miles`, `average_risk`.
- `recommendation`: `route_index`, `order` (best first), `reason`, `incomplete_weather`.
- `notices[]`: when fewer than 3 routes were found, or when Open-Meteo refused or failed for some
  checkpoints (those become Unknown).
- `corridor_grid`: `spacing_mi`, `points` as `[lon, lat]` pairs.

**Errors**

| Status | When                                                       | Body                                                                                        |
| ------ | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 400    | Invalid input                                              | DRF field errors, e.g. `{"load_lb": ["Ensure this value is less than or equal to 45000."]}` |
| 422    | TomTom found no truck route                                | `{"error": "No truck route was found between these places."}`                               |
| 502    | TomTom failed                                              | `{"error": "TomTom is unavailable; try again later."}`                                      |
| 503    | TomTom refused (429, e.g. quota used up), or no key is set | `{"error": "..."}`                                                                          |

Open-Meteo trouble never fails a plan: the affected checkpoints become Unknown and a notice explains
why.

## Providers and attribution

- **[TomTom](https://www.tomtom.com/)**: truck routing (Routing API v1, `travelMode=truck`) and place
  suggestions (Orbis Places search).
  - Only the server holds the key.
  - TomTom's terms allow drawing its routes on an OSM basemap with TomTom attribution, but not a
    shared server cache of its results, so nothing from TomTom is cached.
- **[Open-Meteo](https://open-meteo.com/)**: hourly forecasts in mph and inches, under
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- **[OpenFreeMap](https://openfreemap.org/)**: the Dark basemap, built on OpenMapTiles and
  © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors.

The map's attribution control credits all of them: "Routes © TomTom", "Weather Open-Meteo (CC BY
4.0)", and OpenFreeMap / OpenMapTiles / OpenStreetMap from the style.

## Hosting for $0

- **Vercel Hobby.**
  - Free, with no card, but for personal, non-commercial use only.
  - Monthly allowances include 1M function invocations, 4 h of active CPU, 360 GB-h of provisioned
    memory and 100 GB of fast data transfer.
  - A Hobby team that goes over is paused, not billed.
  - Functions run in one region (`iad1` by default), with a 300 s maximum duration.
- **Open-Meteo.**
  - The free API is for non-commercial use only, under 10,000 calls a day, 5,000 an hour and 600 a
    minute.
  - Limits apply per IP address. Server-side checkpoint requests share Vercel's IPs, so they may be
    throttled sooner; throttled checkpoints show as Unknown with a notice.
  - The heatmap's requests come from each user's own IP.
- **TomTom.**
  - The free tier needs no card and gives a monthly allowance per API: 20,000 Routing API requests a
    month at the time of writing, and less for search.
  - A plan uses 1 routing request, or up to 5 when it needs detours.
  - When a quota runs out, the API answers 503 with TomTom's refusal.

## Deploying to Vercel

1. Sign up for a free [Vercel](https://vercel.com/signup) Hobby account with GitHub (no card).
2. Add New → Project → import this repository.
   - Leave the root directory at the repo root and the build settings at their defaults: `vercel.json`
     defines both services.
   - Keep "Enable access to System Environment Variables" on (the default). `VERCEL_ENV` switches on
     the deployed settings.
3. Under Environment Variables, set the two required variables from the table above for Production
   and Preview: `TOMTOM_API_KEY`, and `DJANGO_SECRET_KEY` from
   `python3 -c "import secrets; print(secrets.token_urlsafe(50))"`. Add `DJANGO_ALLOWED_HOSTS` only
   for a custom domain.
4. Under Settings → Git, make sure the **production branch is `release`** (the repo's default
   branch).
5. Deploy. Every push to `release` then deploys to production, and other branches get preview URLs.
   Deployment Protection puts preview URLs behind a Vercel login by default; the production URL is
   public.

**CLI alternative.** Run `npx vercel@69 login`, then `make deploy` (it links the project on the first
run).

**Checking locally first.**

- `make prod-local` serves the production build and runs Django with the deployed settings: DEBUG
  off, a secret key required, Vercel hosts allowed.
- `source backend/.venv/bin/activate && npx vercel@69 dev --local` runs both services through
  Vercel's own router on :3000, without an account.

## Testing and CI

- **Backend:** 350 pytest tests. They cover every threshold edge, load-rule weight edge, schedule rule
  and ranking criterion. The 44 golden cases run here, and TomTom and Open-Meteo are exercised against
  recorded fixtures. Tests never touch the network.
- **Frontend:** 324 Vitest tests. They cover the same 44 golden cases through the TypeScript
  classifier, the heatmap data layer (including a 429), the GeoJSON mapping, truck interpolation and
  the components.
- **End to end:** 4 Playwright tests run on the production build at laptop (1440 px) and phone (390 px)
  widths, with every outside service mocked. Together they make 7 runs.
- **CI:** GitHub Actions runs `make lint`, `make test` and `make e2e` on every pull request.

**Measured locally:**

- A live Chicago → Denver plan returns 3 routes (1,006, 1,213 and 1,338 mi) and a 150-point grid in
  about 5 s.
- Salt Lake City → Cheyenne takes about 4.5 s.
- Dragging the slider on the production build makes 0 network requests and 0 long tasks.

## Limitations

- **Rest rules.** The hours-of-service rules are simplified: no sleeper-berth splits, no 60/70-hour
  weekly limit, and the driver starts fresh at departure.
- **What counts as weather.** Only wind, rain and snow at the ETA's forecast hour count. There is no
  ice, visibility, temperature, road closure or traffic-incident data, and gusts aren't classified.
- **Truck details.** TomTom gets the truck's weight and commercial status only. No dimensions or
  hazmat class are sent.
- **Heatmap range.** The heatmap covers 0–48 h from departure, so later hours of a longer trip are not
  shaded.
- **Cache and cold starts.**
  - The weather cache lives in each function instance's memory, with no shared store, so a cold start
    begins empty.
  - The first API call after idle waits for Django to start: about 1.7 s after 20 min idle, against
    0.6–0.9 s warm. The page's health call hides most of that. A plan takes about 5.5 s either way,
    spent mostly waiting on TomTom and Open-Meteo.
- **Open endpoints.** The API has no authentication or rate limiting, so public traffic spends the
  TomTom quota.
- **US only.** Place suggestions are limited to the US.
- **Map keyboard access.** Checkpoints on the map can't be reached by keyboard. The route panel's risk
  strip carries the same levels.

## Layout

- `backend/config/`: settings, URLs and WSGI.
- `backend/api/`: DRF views, serializers and presenters.
- `backend/trips/`: the planner and route search.
- `backend/providers/`: TomTom and Open-Meteo clients.
- `backend/domain/`: the pure rules (risk, schedule, scoring, ranking, corridor grid).
- `frontend/src/`:
  - `trip/`: form and examples;
  - `map/`: MapLibre layers, popups, trucks and heatmap;
  - `panel/`: route cards and risk strips;
  - `forecast/`: slider and clock;
  - `heatmap/`: Open-Meteo data layer;
  - `risk/`: TypeScript classifier and colours.
- `frontend/e2e/`: Playwright tests.
- `shared/`: test data used by both apps (the risk golden cases).
- `vercel.json`: the two Vercel services and the `/api` rewrite.
- `docs/walkthrough.md`: outline for the Loom walkthrough.
- `docs/how-it-works.md`: plain-English walkthrough of the app, with worked examples.
- `docs/decisions.md`: each tool and approach chosen, the alternatives and why they were left.
