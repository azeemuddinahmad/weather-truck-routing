# How the app works

## 1. What we built

A web app that recommends the safest truck route between two US places, by weather, load weight and
travel time. You enter an origin, a destination, a departure (up to 7 days ahead), the load (0 to
45,000 lb) and how often to check the weather.

- **Live:** https://weather-truck-routing-rho.vercel.app/
- **Stack:** Django + Django REST Framework API, React + Vite + TypeScript, a MapLibre map on
  OpenFreeMap tiles, TomTom truck routes, Open-Meteo weather, hosted on Vercel. All on free tiers.

## 2. How a trip is planned

1. **Routes.** The app gets up to 3 truck routes from TomTom.
2. **Checkpoints.** Each route gets a checkpoint at mile 0, then every 10, 25 or 50 road miles, plus
   the destination.
3. **Arrival time.** Each checkpoint gets an ETA: the departure, plus TomTom's driving time to that
   mile, plus any rest on the way: a 30-minute break after 8 hours of driving, and a 10-hour
   off-duty rest after 11 hours of driving.
4. **Weather.** Each checkpoint gets the Open-Meteo forecast for the hour the truck arrives.

**Example: Chicago → Denver**, checked every 25 miles, leaving at 8:00 AM.

- The route is about 1,006 miles, so it gets 42 checkpoints: miles 0, 25, 50 … 1,000 and 1,006.
- It needs 13 h 50 min of driving, plus a 30-minute break near mile 576 and a 10-hour rest at mile
  800. The truck reaches Denver about 8:20 AM the next day: 24 h 20 min in total.
- So mile 825 is judged on the next morning's 6 AM forecast, not the evening's: the truck is parked
  overnight.

## 3. Risk levels

Each checkpoint is rated on **sustained wind** (the steady wind speed), **rain** and **snow**.

| Level     | Wind (mph)     | Rain (in/hr)       | Snow (in/hr)     |
| --------- | -------------- | ------------------ | ---------------- |
| Low       | under 25       | under 0.10         | under 0.5        |
| Moderate  | 25 to under 35 | 0.10 to under 0.25 | 0.5 to under 1.0 |
| High      | 35 to under 45 | 0.25 to under 0.50 | 1.0 to under 2.0 |
| Severe    | 45 to under 55 | 0.50 to 1.00       | 2.0 to 3.0       |
| No Travel | 55 or more     | over 1.00          | over 3.0         |

- A checkpoint takes the **worst** of wind, rain and snow. Its reason names the reading that decided.
- A stretch of road between two checkpoints takes the **worse** of its two ends.
- Gusts are shown, but not rated.

**Example.** On Seattle → Boise, mile 50 near Snoqualmie Pass had 1.24 in/hr of snow, between 1.0
and 2.0: "Snow 1.24 in/hr → High".

## 4. Load

The load is the cargo only. The app uses it in two places.

**1. Route search (TomTom).** TomTom needs the whole truck's weight to avoid roads it can't use, so
we send load + 35,000 lb (an assumed empty tractor and 53-ft trailer).

- 42,000 lb load → 42,000 + 35,000 = **77,000 lb** sent to TomTom.

**2. Risk rules.** The brief's load rules use the load alone, and make wind stricter:

- 35 to under 45 mph with a load **over** 40,000 lb → Severe;
- 45 to under 55 mph with a load **over** 30,000 lb → No Travel.

So 42,000 lb is over 40,000, and 39 mph wind goes from High to **Severe**:
"Wind 39 mph + 42,000 lb → Severe" (seen on windy I-80). But 30,000 lb (Seattle → Boise) is not
_over_ 30,000, so no load rule applies.

**Why the form stops at 45,000 lb:** the US federal gross weight limit is 80,000 lb.
80,000 − 35,000 (empty truck) = **45,000 lb** maximum load.

## 5. Unknown weather

If a forecast is missing, for example because the weather service hit its usage limit, the
checkpoint is **Unknown** (a grey dot) and a notice says why. Missing data is no evidence that a road
is safe, so Unknown never counts as Low, and a route with any Unknown miles ranks below every fully
checked route.

## 6. Picking the recommended route

Each route gets its miles at each level and an **average risk**, weighted by miles: Low counts 0,
Moderate 1, High 2, Severe 3, No Travel 4. The first difference in this order decides:

complete weather → fewest No Travel miles → fewest Severe → fewest High → lowest average risk →
shortest total trip time.

**Example: Seattle → Boise.** All three routes had 20 High miles and nothing worse, so the average
decided. The 638-mile route spread those 20 High miles over more road and won: "Lowest average risk:
0.06 vs 0.08", even though it took 14 h 28 min longer than the shortest. Risk comes before time.

**When everything is calm**, every checkpoint is Low, so trip time decides, and a calm-forecast note
says so.

## 7. The map, heatmap and slider

- The selected route (the recommended one at first) is bright, the others grey. Its checkpoints are
  dots coloured by level, and pause badges mark rest stops. Click any of them for details.
- Each route card has a risk strip, coloured stretch by stretch, and its miles at each level.
- The **heatmap** shades weather risk around the routes, with the same rules and load. The slider
  moves it from departure to 48 hours later, and a truck on each route moves to where its schedule
  puts it. All 49 hours are downloaded once, so dragging is instant.
- Once you've planned a trip, changing the interval re-plans it by itself, because it changes the
  checkpoints: 25 → 10 miles takes Chicago → Denver from 42 checkpoints to 102.

## 8. Limits

- **Forecasts change.** The same trip planned later can get different levels and a different pick.
- **Simplified rules.** Only wind, rain and snow count: no ice, visibility, closures or traffic. The
  rest rules are simplified, and the heatmap covers only a trip's first 48 hours.
- **Free tiers, US only.** Heavy use can turn checkpoints Unknown or make the heatmap unavailable.
  Place suggestions cover the US only.
