// Open-Meteo hourly forecasts for many points, fetched by the browser in a few batched requests.
import type { Forecast } from '../risk/rules'

const OPEN_METEO_URL = 'https://api.open-meteo.com/v1/forecast'
// The backend's variables and units, minus gusts, which are never classified.
const HOURLY = ['wind_speed_10m', 'rain', 'showers', 'snowfall'] as const
const BATCH_SIZE = 50 // locations per request, as on the backend, keeping URLs short
const TIMEOUT_MS = 10_000
const HOUR_MS = 3_600_000

// LonLat is a point as the plan response's corridor grid sends it.
export type LonLat = [lon: number, lat: number]

// HourWindow is a run of whole UTC hours, each named by Open-Meteo's label: the hour's end.
export interface HourWindow {
  firstHour: number // epoch ms
  hours: number
}

// WeatherFailure is why forecasts are missing: a 429 refusal, or any other failure.
export type WeatherFailure = 'refused' | 'failed'

// HourlyForecasts holds one forecast per point and hour (null if absent), or why there are none.
export type HourlyForecasts =
  | { ok: true; forecasts: (Forecast | null)[][] }
  | { ok: false; reason: WeatherFailure }

type HourlyField = 'time' | (typeof HOURLY)[number]
type HourlyBody = Record<HourlyField, (number | null)[]>

// coveringHour is the end of the UTC hour holding `ms`, or `ms` if on the hour.
// It matches the backend's covering_hour: Open-Meteo labels each hour's totals by its end.
export function coveringHour(ms: number): number {
  const start = Math.floor(ms / HOUR_MS) * HOUR_MS
  return start === ms ? start : start + HOUR_MS
}

// fetchHourlyForecasts fetches `window` at every point; one failed batch fails them all.
// Cancelling `signal` rejects with its reason; a timeout counts as a failure.
export async function fetchHourlyForecasts(
  points: readonly LonLat[],
  window: HourWindow,
  signal?: AbortSignal,
): Promise<HourlyForecasts> {
  const batches: LonLat[][] = []
  for (let i = 0; i < points.length; i += BATCH_SIZE) {
    batches.push(points.slice(i, i + BATCH_SIZE))
  }
  const results = await Promise.all(
    batches.map((batch) => fetchBatch(batch, window, signal)),
  )

  const failures = results.filter((result) => typeof result === 'string')
  if (failures.length > 0) {
    return {
      ok: false,
      reason: failures.includes('refused') ? 'refused' : 'failed',
    }
  }
  return {
    ok: true,
    forecasts: results.flatMap((result) =>
      Array.isArray(result) ? result : [],
    ),
  }
}

async function fetchBatch(
  batch: LonLat[],
  window: HourWindow,
  signal?: AbortSignal,
): Promise<(Forecast | null)[][] | WeatherFailure> {
  // Our own timer, unlike AbortSignal.timeout, is cleared as soon as the batch settles.
  const timeout = new AbortController()
  const timer = setTimeout(() => timeout.abort(), TIMEOUT_MS)
  try {
    const response = await fetch(forecastUrl(batch, window), {
      signal: signal
        ? AbortSignal.any([signal, timeout.signal])
        : timeout.signal,
    })
    if (response.status === 429) return 'refused'
    if (!response.ok) return 'failed'
    return parse(await response.json(), batch.length, window)
  } catch {
    if (signal?.aborted) throw signal.reason
    return 'failed'
  } finally {
    clearTimeout(timer)
  }
}

function forecastUrl(
  batch: LonLat[],
  { firstHour, hours }: HourWindow,
): string {
  const params = new URLSearchParams({
    latitude: batch.map(([, lat]) => lat).join(','),
    longitude: batch.map(([lon]) => lon).join(','),
    hourly: HOURLY.join(','),
    wind_speed_unit: 'mph',
    precipitation_unit: 'inch',
    timeformat: 'unixtime',
    timezone: 'GMT',
    start_hour: hourParam(firstHour),
    end_hour: hourParam(firstHour + (hours - 1) * HOUR_MS),
  })
  return `${OPEN_METEO_URL}?${params}`
}

// One location comes back as an object, several as an array in request order.
function parse(
  body: unknown,
  count: number,
  window: HourWindow,
): (Forecast | null)[][] {
  const entries = Array.isArray(body) ? body : [body]
  if (entries.length !== count) {
    throw new Error(`Expected ${count} locations, got ${entries.length}`)
  }
  return entries.map((entry) => parseHourly(entry, window))
}

function parseHourly(
  entry: unknown,
  { firstHour, hours }: HourWindow,
): (Forecast | null)[] {
  const hourly = (entry as { hourly?: unknown } | null)?.hourly
  if (!isHourlyBody(hourly)) throw new Error('Open-Meteo sent no hourly data')

  const forecasts: (Forecast | null)[] = Array(hours).fill(null)
  hourly.time.forEach((seconds, i) => {
    const hour = ((seconds ?? NaN) * 1000 - firstHour) / HOUR_MS
    if (!Number.isInteger(hour) || hour < 0 || hour >= hours) return
    const rain = hourly.rain[i] ?? null
    const showers = hourly.showers[i] ?? null
    forecasts[hour] = {
      wind_mph: hourly.wind_speed_10m[i] ?? null,
      rain_in_hr: rain === null || showers === null ? null : rain + showers,
      snow_in_hr: hourly.snowfall[i] ?? null,
    }
  })
  return forecasts
}

function isHourlyBody(hourly: unknown): hourly is HourlyBody {
  if (typeof hourly !== 'object' || hourly === null) return false
  const fields = hourly as Record<string, unknown>
  return ['time', ...HOURLY].every((field) => Array.isArray(fields[field]))
}

function hourParam(ms: number): string {
  return new Date(ms).toISOString().slice(0, 16) // yyyy-mm-ddThh:mm, in GMT
}
