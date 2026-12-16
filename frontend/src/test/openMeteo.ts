// Fake Open-Meteo forecast API for tests, answering like the live service.
import { vi } from 'vitest'

const HOUR_MS = 3_600_000

// FakeHour is one location's readings for an hour; omitted ones are calm and dry.
export interface FakeHour {
  wind_speed_10m?: number | null
  rain?: number | null
  showers?: number | null
  snowfall?: number | null
}

// FakeWeather gives the readings at a location for the hour labelled `hourMs` (the hour's end).
export type FakeWeather = (lat: number, lon: number, hourMs: number) => FakeHour

// openMeteoBody answers a forecast URL: an object for one location, else an array in order.
export function openMeteoBody(url: URL, weather: FakeWeather = () => ({})) {
  const params = url.searchParams
  const lats = params.get('latitude')!.split(',').map(Number)
  const lons = params.get('longitude')!.split(',').map(Number)
  const start = Date.parse(`${params.get('start_hour')}Z`)
  const end = Date.parse(`${params.get('end_hour')}Z`)
  const times: number[] = []
  for (let hour = start; hour <= end; hour += HOUR_MS) times.push(hour)

  const locations = lats.map((lat, i) => {
    const hours = times.map((hour) => ({
      wind_speed_10m: 10,
      rain: 0,
      showers: 0,
      snowfall: 0,
      ...weather(lat, lons[i], hour),
    }))
    return {
      latitude: lat,
      longitude: lons[i],
      ...(i > 0 && { location_id: i }),
      hourly: {
        time: times.map((hour) => hour / 1000),
        wind_speed_10m: hours.map((reading) => reading.wind_speed_10m),
        rain: hours.map((reading) => reading.rain),
        showers: hours.map((reading) => reading.showers),
        snowfall: hours.map((reading) => reading.snowfall),
      },
    }
  })
  return locations.length === 1 ? locations[0] : locations
}

// fakeOpenMeteo is a fetch mock answering every forecast request from `weather`.
export function fakeOpenMeteo(weather?: FakeWeather) {
  return vi.fn<typeof fetch>(async (input) =>
    Response.json(openMeteoBody(new URL(String(input)), weather)),
  )
}

// requestedUrls lists the URLs a fetch mock was called with.
export function requestedUrls(fetchMock: {
  mock: { calls: Parameters<typeof fetch>[] }
}) {
  return fetchMock.mock.calls.map(([input]) => new URL(String(input)))
}
