# Decisions: what we used, what else we considered, and why

The brief set React and Django. The project also had to cost $0 and use no service that needs a
payment card, and most choices below follow from that. Free-tier figures are as recorded at the
time of building (Dec 2026). [how-it-works.md](how-it-works.md) explains the app, and the
[README](../README.md) has the exact rules.

## Summary

| Area            | Chose                                   | Main alternatives                       | Deciding reason                        |
| --------------- | --------------------------------------- | --------------------------------------- | -------------------------------------- |
| Routing         | TomTom                                  | HERE, Google, Mapbox, OpenRouteService  | Free, no card, truck weight            |
| Weather         | Open-Meteo                              | Tomorrow.io, NWS, OpenWeather           | No key; callable from the browser      |
| Map             | MapLibre GL + OpenFreeMap               | Leaflet + Leaflet.heat, Mapbox GL JS    | GPU heatmap; no key                    |
| Frontend build  | Vite + React + TypeScript               | Next.js                                 | One map page; Django is the server     |
| Backend         | Django + DRF, pure rules layer          | None weighed                            | Rules tested without the network       |
| Hosting         | Vercel Hobby                            | Render, Fly.io, Cloudflare + Alwaysdata | $0, no card, one project               |
| Deploys         | Git integration                         | Vercel CLI                              | A preview for every PR                 |
| Heatmap         | Browser weather, even grid, weight swap | Server-side heatmap data                | Smooth slider; per-visitor rate limits |
| Unknown weather | Ranks last                              | Count as No Travel; ignore              | Never prefer an unchecked route        |
| Truck weight    | Load + 35,000 lb to TomTom              | Extra field; load only                  | Respect road weight limits             |
| Demo data       | Live only                               | "Demo storm" toggle                     | Project owner declined it              |
| Look            | Dark dispatch console                   | Road-sign theme, light modern           | Risk colours stand out                 |
| Interval change | Re-plan                                 | Re-sample endpoint                      | No trust in browser-sent routes        |
| Testing         | Shared golden cases, Playwright, CI     | Manual browser checks                   | Python and TypeScript can't drift      |

## Routing: TomTom

**Chose:** TomTom Routing API v1 in truck mode, with the truck's weight and 2 alternatives, plus its
US place search. (The newer Orbis routing had no truck mode.) Only Django holds the key.

**Other options:**

- **HERE** was the first pick: up to 7 routes, a truck mode and suggestions on one key. We dropped it
  when signup asked for a card. HERE had retired its no-card plan in Aug 2025. Past 5,000 free truck
  routes a month it bills the card automatically, and its usage limits only send alerts.
- **Google Routes:** its terms forbid showing results on a non-Google map.
- **Mapbox:** no truck profile, and its place results may only be shown on a Mapbox map.
- **OpenRouteService:** alternative routes only on trips under 100 km.
- **Stadia Maps'** terms ban calling it through a server or caching it there.
- **GraphHopper's** free plan, **OSRM** and **LocationIQ** have no truck mode, and **Geoapify**
  documents no alternative routes.

**Why:** TomTom was the only free option with no card that takes truck weight and returns
alternatives on 1,000-mile trips. Over quota it answers 429 rather than billing, and its
per-instruction travel times feed the ETAs. Its terms allow drawing its routes on a non-TomTom map
with TomTom's copyright shown.

**Trade-off we accepted:** routing responses are marked `no-cache`, so nothing from TomTom is
stored and every plan spends 1 to 5 routing requests from a free quota of 20,000 a month. TomTom
doesn't always return 3 distinct routes, so the app adds detours and says when it still can't
find 3.

## Weather: Open-Meteo

**Chose:** Open-Meteo hourly forecasts. The server fetches checkpoint weather; the browser fetches
heatmap weather.

**Other options:**

- **Tomorrow.io:** needs a key, and its free limits looked low (about 25 calls an hour, unverified).
- **US National Weather Service:** wind comes as text with no gust, and rain and snow come in
  6-hour blocks.
- **OpenWeather One Call 3.0:** 48 h ahead only, rain and snow in mm/h, and a separate subscription.

**Why:** no key; wind in mph and rain and snow in inches; many points per request; and it accepts
calls straight from the browser, so the heatmap's requests count against each visitor's own IP.

**Trade-off we accepted:** it's for non-commercial use, with limits per IP (600 a minute, 5,000 an
hour, 10,000 a day). Server calls share Vercel's IPs, so they're batched and cached for 1 h. A
refusal turns the affected checkpoints into Unknown with a notice; the plan never fails.

## Map and tiles: MapLibre GL + OpenFreeMap

**Chose:** MapLibre GL through `react-map-gl/maplibre`, on OpenFreeMap tiles.

**Other options:** Leaflet with Leaflet.heat, or Mapbox GL JS.

**Why:** MapLibre draws on the GPU and has a built-in heatmap layer whose weighting can change
without reloading data. Leaflet.heat redraws a canvas on every slider step, which is less smooth.
Mapbox needs an account and token. OpenFreeMap needs no key and has no usage limit, only
attribution.

**Trade-off we accepted:** we depend on WebGL and a free tile service we don't control. If either
fails, the route panel still compares the routes.

## Frontend build: Vite + React + TypeScript

**Chose:** Vite, React 19 and TypeScript, with Vitest.

**Other options:** Next.js.

**Why:** Next.js's strengths (server rendering, API routes) would duplicate Django and add a second
server. The app is one map page with no SEO need, and the map needs the browser's WebGL anyway. Vite
builds static files for Vercel's CDN, so Django is the only part with a cold start.

**Trade-off we accepted:** no server-rendered first paint. Next.js would suit many content pages or
no separate backend.

## Backend: Django + DRF with a pure rules layer

**Chose:** Django and Django REST Framework, with no database. `domain/` holds the rules in plain
Python with no network or Django code. `providers/` holds the TomTom and Open-Meteo clients,
`trips/` the planner (which takes its providers as interfaces), and `api/` the DRF views.

**Other options:** the brief set Django. DRF was our pick for validation; no alternative was weighed
in depth.

**Why:** the rules carry the most marks. Pure code lets tests hit every threshold edge without mocks.

**Trade-off we accepted:** more files than one views module, and nothing shared between function
instances.

## Hosting: Vercel Hobby

**Chose:** one Vercel project using Services (in beta at the time): the React build on the CDN and
Django as one Python function, with `/api/*` rewritten to it. One origin means no CORS setup.

**Other options:**

- **Render** was the first pick. Its free instance sleeps after 15 min and takes about a minute to
  wake.
- **Fly.io** (always on) led an early comparison of cheap hosts, but it needs a card, as do
  **Northflank** and **Oracle**; **Google Cloud Run** needs a billing account.
- **Railway** sleeps, **PythonAnywhere** serves one request at a time, **Koyeb** and **Heroku** have
  no free plan for new users, and **Cloudflare** and **Netlify** suited only the frontend.
- **Cloudflare for the frontend plus Alwaysdata for Django** was the runner-up. It never sleeps, but
  it gives a quarter of a CPU and 256 MB, has unconfirmed card rules, and needs two deploys and CORS.

**Why:** no card, one deploy, a CDN for the page, and going over a limit pauses the account rather
than billing it. We'd move Django to Alwaysdata only if the cold start proved noticeable.

**Trade-off we accepted:** on production the first API call took 1.7 s after 20 min idle (0.6–0.9 s
warm), and a `/api/health` call on page load hides most of it, so Alwaysdata wasn't needed. The
weather cache lives in each instance's memory, and Hobby is for non-commercial use only.

## Deploying: Git integration, not CLI deploys

**Chose:** Vercel's Git integration, with `release` as the production branch.

**Other options:** `vercel deploy --prod` from the dev machine (still there as `make deploy`).

**Why:** merges deploy on their own, every PR gets a preview to check before merging, and no Vercel
login is kept locally.

**Trade-off we accepted:** a merge is a production deploy, so each one waited for the project
owner's go.

## Heatmap: browser-fetched weather on an even grid

**Chose:** the plan returns an even grid of up to about 150 points around the routes. The browser
fetches hours 0–48 for them from Open-Meteo (at most 3 requests) and classifies each point and hour
with the rules from `/api/risk-rules`. The slider changes only the heatmap layer's weighting, at most
once per frame; a drag makes 0 network requests and 0 long tasks.

**Other options:**

- **Server-side heatmap data**, the original plan, would send every grid forecast from the host's
  shared IPs.
- **Points along the routes:** the heatmap adds overlapping points together, so crowded areas would
  look riskier. An even grid makes colour mean risk.
- Server-rendered images and extra libraries such as deck.gl were not evaluated in depth.

**Why:** loading all 49 hours once and swapping only the weighting keeps the slider smooth.

**Trade-off we accepted:** two risk classifiers (Python and TypeScript) to keep in step, only 0–48 h
shaded, and one failed request hides the whole heatmap.

## Logic calls

**Unknown weather ranks last** (the owner's choice).

- **Chose:** any route with Unknown miles ranks after every fully checked route. Unknown never
  counts as Low. If every route has Unknown miles, the recommendation carries a warning.
- **Other options:** count Unknown miles as No Travel, or ignore them with a warning.
- **Why:** never prefer a route we couldn't check. Counting them as No Travel would mix "dangerous"
  with "unchecked".
- **Trade-off we accepted:** a checked route with real High miles beats an unchecked one that may
  have been calm.

**Truck weight** (the owner's choice).

- **Chose:** TomTom gets the load plus an assumed 35,000 lb empty truck (tractor and 53-ft trailer).
  The load is capped at 45,000 lb to stay within the 80,000 lb federal limit. Risk uses the load
  alone.
- **Other options:** an empty-weight form field, or the load only (as first built).
- **Why:** TomTom avoids weight-limited roads and bridges, and with the load alone a 40,000 lb load
  was routed like a light truck. A new field would add input the spec didn't ask for.
- **Trade-off we accepted:** 35,000 lb is an assumption, and loads over 45,000 lb are refused.

**Sustained wind is classified; gusts are only shown.**

- **Chose:** sustained wind sets the level; the checkpoint popup shows the gust.
- **Other options:** classifying gusts, not evaluated in depth.
- **Why:** the spec leaves it open, so this was a stated assumption in the approved plan.
- **Trade-off we accepted:** a gusty day with moderate sustained wind reads lower.

**A stretch takes the worse of its two ends.**

- **Chose:** the miles between two checkpoints count at the worse of their two levels.
- **Other options:** not evaluated in depth.
- **Why:** the spec leaves it open, so this was a stated assumption. A hazard at either end always
  counts.
- **Trade-off we accepted:** one bad checkpoint colours the miles on both sides, so a 50 mi interval
  counts more hazard miles than a 10 mi one for the same storm.

**No demo storm.**

- **Chose:** live forecasts only.
- **Other options:** a labelled "demo storm" toggle, so the ranking changes on any day.
- **Why:** the owner declined it. It was also flagged as something reviewers might read as faked data.
- **Trade-off we accepted:** on calm days every route is Low, and the calm-forecast note says so.
  Severe appeared live once (the I-80 load rule, 16 Dec). By 17 Dec no demo trip's 7-day forecast
  reached Severe or No Travel.

## Look: dark dispatch console

**Chose:** a dark theme with a full-screen map, floating panels, a self-hosted font and risk colours
that stay distinct for colour-blind users at WCAG AA contrast.

**Other options:** keep the first build's road-sign theme, a light modern look, or two mockups
first.

**Why:** the road-sign theme was an early pick, not a requirement, and looked dated. The heatmap and
risk colours stand out most against dark.

**Trade-off we accepted:** extra contrast work (more opaque panels, a stronger Low colour). On phones
the panels stack; a pull-up sheet was offered and not taken.

## Interval change: re-plan, not re-sample

**Chose:** once a trip is shown, picking another interval re-runs the plan. A newer request replaces
an older one.

**Other options:** keep requiring the Plan routes button, or a re-sample endpoint that takes the
current route shapes and redoes only checkpoints and weather.

**Why:** at 10 mi a route gets about 2.5 times the checkpoints of 25 mi, and the recommendation can
change. A re-sample endpoint would be faster but would trust route shapes sent by the browser, and
TomTom's terms leave no server copy to re-sample. Other edits still wait for the button, so typing
doesn't spend TomTom quota.

**Trade-off we accepted:** each change costs a TomTom request and a wait of about 5 s.

## Testing and CI

**Chose:** 44 shared golden risk cases run by both pytest and Vitest; tests that never touch the
network; Playwright end-to-end tests at laptop and phone widths with outside services mocked; and
GitHub Actions running `make lint`, `make test` and `make e2e` on every PR.

**Other options:** manual browser checks alone. Playwright was flagged as extra setup that overlaps
them.

**Why:** the golden cases stop the two classifiers drifting apart, and CI gives every PR a gate.

**Trade-off we accepted:** mocked tests can't catch a provider changing its responses. Only
`make smoke` and the browser checks touch live services, and neither runs in CI.
