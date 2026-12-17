# How the app works

This app recommends the safest route for a truck trip between two places in the US. It gets up to
three truck routes from TomTom (a mapping company), works out when the truck reaches points along
each one, and checks the wind, rain and snow forecast for that hour. It rates every stretch of road
from Low to No Travel, picks a route and says in one line why.

## 1. What you put in, and what you get back

| Field                       | What it means                                                                                      | Example     |
| --------------------------- | -------------------------------------------------------------------------------------------------- | ----------- |
| **Origin**, **Destination** | Type two or more letters and pick a US place from the suggestions                                  | Chicago, IL |
| **Departure**               | Any time from now up to 7 days ahead                                                               | 8:00 AM     |
| **Load (lb)**               | The cargo's weight, not the truck's: 0 to 45,000 lb                                                | 42,000      |
| **Check the weather every** | The gap between **checkpoints**, the spots where weather is checked: 10, 25 (the default) or 50 mi | 25 mi       |

Press **Plan routes**. A few seconds later you get up to **3 routes**, listed safest first as Route 1,
2 and 3. Route 1 carries a **Recommended** badge and a reason, e.g. "Shortest total trip time: 24 h
20 min vs 27 h 01 min". Times show in your own time zone. The **Example trips** buttons plan at once,
leaving at the next full hour.

## 2. How a trip is planned

The example is Chicago → Denver with a 42,000 lb load, checked every 25 miles, planned on
17 December 2026.

**Step 1: three truck routes.** The app asks TomTom for a truck route and two alternatives. It gives
the truck's weight as the load plus 35,000 lb for an empty tractor and 53-ft trailer (77,000 lb here),
so TomTom picks roads a truck that heavy may use. With the truck, a 45,000 lb load reaches the
80,000 lb federal limit, hence the cap. If TomTom finds fewer than three, the app asks for detours;
if it still has fewer, a notice says so. Here the routes were about 1,006, 1,165 and 1,338 miles.

**Step 2: checkpoints.** They sit at mile 0, then every 10, 25 or 50 road miles, plus the
destination. The 1,006-mile route gets miles 0, 25, 50 … 1,000 and 1,006: 42 checkpoints.

**Step 3: when the truck gets there.** Each checkpoint gets an **ETA** (estimated time of arrival):
the departure time, plus TomTom's truck driving time to that mile, plus any rest on the way. The app
uses simplified rules for drivers' hours, starting fresh at departure:

- a **30-minute break** after 8 hours of driving;
- a **10-hour off-duty rest** after 11 hours of driving or 14 hours on duty, whichever comes first
  (with these numbers, the 11 hours always does).

The route needs 13 h 50 min of driving. Leaving at 8:00 AM:

| Mile  | Clock              | What happens                                    |
| ----- | ------------------ | ----------------------------------------------- |
| 0     | 8:00 AM            | Leave Chicago                                   |
| 575   | 3:59 PM            | Checkpoint                                      |
| 576   | 4:00 – 4:30 PM     | 30-minute break: 8 hours of driving done        |
| 600   | 4:49 PM            | Checkpoint; its ETA includes the break          |
| 800   | 7:30 PM – 5:30 AM  | 10-hour off-duty rest: 11 hours of driving done |
| 825   | 5:49 AM (next day) | Checkpoint; its ETA includes both rests         |
| 1,006 | about 8:20 AM      | Arrive in Denver                                |

So the card shows **Driving** 13 h 50 min and **Total** 24 h 20 min; the difference is rest. (On
16 December the same trip came to 24 h 31 min: driving times shift a little between runs.)

**Step 4: the weather for that hour.** For each checkpoint the app gets the hourly forecast from
Open-Meteo, a free weather service, for the hour the ETA falls in. Forecast hours are labelled by
their end, so an ETA of 3:59 PM uses the 4 PM forecast. Mile 825 is judged on the next morning's
6 AM forecast, not the evening's, because the truck is parked overnight. What matters is the weather
when the truck is there.

## 3. The risk rules

Each checkpoint gets a level from three readings: **sustained wind** (the steady wind speed), and
**rain** and **snow** in inches per hour.

| Level     | Wind (mph)     | Rain (in/hr)       | Snow (in/hr)     |
| --------- | -------------- | ------------------ | ---------------- |
| Low       | under 25       | under 0.10         | under 0.5        |
| Moderate  | 25 to under 35 | 0.10 to under 0.25 | 0.5 to under 1.0 |
| High      | 35 to under 45 | 0.25 to under 0.50 | 1.0 to under 2.0 |
| Severe    | 45 to under 55 | 0.50 to 1.00       | 2.0 to 3.0       |
| No Travel | 55 or more     | over 1.00          | over 3.0         |

So exactly 25 mph is Moderate, and exactly 1.00 in/hr of rain or 3.0 in/hr of snow is still Severe.

**Load rules** make wind stricter for heavy cargo:

- 35 to under 45 mph with a load **over** 40,000 lb is **Severe**;
- 45 to under 55 mph with a load **over** 30,000 lb is **No Travel**;
- 55 mph or more is No Travel for any load.

"Over" means strictly over: exactly 40,000 lb in a 35 mph wind stays High.

The checkpoint takes the **worst** of wind (after the load rules), rain and snow, and its reason
names the reading that decided. On a tie, wind is named first, then rain, then snow.

- **A load rule.** On the windy I-80 example (42,000 lb) on 16 December, mile 350 had 39 mph of
  sustained wind. That alone is High, but the load is over 40,000 lb: "Wind 39 mph + 42,000 lb →
  Severe".
- **Snow.** On Seattle → Boise, leaving 18 December at 17:00 UTC, mile 50 near Snoqualmie Pass had
  1.24 in/hr of snow, between 1.0 and 2.0: "Snow 1.24 in/hr → High".
- **Calm.** On Chicago → Denver, mile 150 had 1.8 mph of wind, no rain and 0.19 in/hr of light snow,
  all under the Low limits: "Wind 1.8 mph → Low".

**Gusts are shown, not rated.** Snoqualmie's 32.9 mph gusts appear in the popup, but only its 12.1 mph
sustained wind counts.

**Stretches between checkpoints** count at the worse of their two ends. At Snoqualmie, checkpoints
were 10 miles apart and only mile 50 was High, so miles 40–50 and 50–60 both count as High: 20 High
miles from one checkpoint.

## 4. Unknown weather

A checkpoint is **Unknown** when its forecast is missing, for example because the weather service hit
its usage limit or failed. Its reason reads "Forecast unavailable → Unknown", its dot is grey, its
popup shows "No data", and a notice says why, e.g. "The weather service's rate limit was reached, so
3 checkpoints have Unknown weather."

Missing data is no evidence that a road is safe, so Unknown never counts as Low:

- a stretch with one Unknown end and one Low end is Unknown (a Moderate or worse end still sets it);
- Unknown miles stay out of the average and show on their own as **Unknown weather**;
- a route with any Unknown miles ranks below every fully checked route.

If every route has Unknown miles, the recommendation comes with a warning: "Weather is missing on
every route, so the recommendation only weighs the miles that could be checked. Plan again shortly
for a full check."

## 5. How the recommended route is picked

Each route gets its miles at each level and an **average risk**, weighted by miles: Low counts 0,
Moderate 1, High 2, Severe 3 and No Travel 4. Routes are compared in this order, and the first
difference decides:

1. complete weather (routes with Unknown miles go last);
2. fewest No Travel miles;
3. fewest Severe miles;
4. fewest High miles;
5. lowest average risk;
6. shortest total trip time, rests included.

Values are compared as shown on screen: miles to 0.1 (rounded up, so any hazard counts), averages to
2 decimals, times to the minute. A full tie keeps TomTom's order.

**When a longer route wins.** The Seattle → Boise run gave three routes (in TomTom's order):

| Route | Miles | High miles | Moderate miles | Average risk | Total time |
| ----- | ----- | ---------- | -------------- | ------------ | ---------- |
| A     | 506   | 20         | 0              | 0.08         | 7 h 35 min |
| B     | 597   | 20         | 10             | 0.08         | 9 h 37 min |
| C     | 638   | 20         | 0              | 0.06         | 22 h 3 min |

None has No Travel or Severe miles, and all have 20 High miles, so the average decides. C spreads the
same 20 High miles over more road, so it wins: "Lowest average risk: 0.06 vs 0.08", even though,
with an overnight rest, it takes 14 h 28 min longer than A. A and B tie at 0.08, so A's shorter trip
puts it second. Risk comes before time, and each card's **Total** shows the cost.

**When everything is calm**, the risk rules all tie at zero and trip time decides. The panel says
"Calm forecast: every checkpoint is Low at the truck's ETA, so routes are ranked by trip time." That
was Chicago → Denver on 17 December.

## 6. The map and the route panel

- **Route lines.** The selected route (the recommended one at first) is bright with a blue glow; the
  others are thin and grey. Click a line or a route card to select it.
- **Checkpoints.** The selected route's checkpoints are dots coloured by level: green Low, yellow
  Moderate, orange High, red Severe, violet No Travel, grey Unknown (see the **Checkpoint risk**
  legend). A dot's popup gives the mile, level, reason, ETA, wind, gust, rain and snow.
- **Rest stops.** A pause badge hangs below the road. Its popup says **Break** or **Off-duty rest**,
  with **Where**, **Starts** and **Ends**.
- **Risk strip.** Each route card has a bar from Mile 0 to the destination, coloured stretch by
  stretch with rest stops marked, then the miles at each level and the **Average risk**, e.g. "0.06
  of 4".

## 7. The heatmap and the 0–48 h slider

A **heatmap** shades a map by colour; here it shows weather risk around the routes, with the same
colours, rules and load as the checkpoints: green is calm, then yellow, orange, red and violet as risk
rises. Where a forecast is missing, nothing is shaded.

It is drawn from an even grid of points around all the routes: at most 150, spaced by trip length
(about 42 miles apart for Chicago → Denver). If points bunched up, the colour would glow where they
crowd, not where the weather is bad.

The slider, **Weather and trucks at**, runs from departure to 48 hours later in 15-minute steps (arrow
keys move 1 hour). As you drag, the heatmap shows that hour's forecast, so you can watch a storm
arrive or pass, and a truck on each route moves to where its schedule puts it, holding still during
breaks and overnight rests.

Dragging is instant because nothing new is downloaded: once the routes appear, the app fetches all
49 hours (0 to 48) for the grid at once, and the slider only switches the hour shown. Measured in the
browser: no network requests and no stalls while dragging. If that download fails, the slider panel
shows "Heatmap temporarily unavailable" and the routes keep working.

## 8. Changing the interval re-plans by itself

Once a trip is on screen, picking another **Check the weather every** option plans it again, as if
you had pressed **Plan routes** with what is in the form. If the form has a mistake, you see the
usual error and nothing is sent. With no trip on screen, it only changes the setting. Change it twice
quickly and only the latest plan shows.

It must re-plan because the interval changes the checkpoints themselves. Going from 25 to 10 miles
takes the 1,006-mile Chicago → Denver route from 42 checkpoints to 102, each needing its own ETA,
forecast hour and level; the miles, averages and recommendation follow from them. A shorter gap can
catch a brief patch of bad weather that a 50-mile gap steps over.

## 9. Limits

- **Forecasts change.** The weather is live, so the same trip planned later can get different levels
  and a different pick. The examples here are from 16 and 17 December 2026.
- **US only.** Place suggestions cover the US only.
- **Free data sources.** TomTom, Open-Meteo and the hosting run on free tiers. Heavy use can hit their
  limits: checkpoints then turn Unknown with a notice, or the heatmap is unavailable.
- **A short cold start.** After sitting idle the server takes a moment to wake: 1.7 s after 20
  minutes idle, against 0.6–0.9 s warm. The page starts waking it on opening, while the form is
  filled in. A plan takes about 5.5 s either way, mostly waiting on TomTom and Open-Meteo.
- **Simplified rules.** Only wind, rain and snow count: no ice, visibility, closures or traffic
  incidents. The hours rules are simplified, and the heatmap covers only a trip's first 48 hours.
