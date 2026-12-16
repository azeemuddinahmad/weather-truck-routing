// Offline stand-ins for the Django API, Open-Meteo, the street map and web fonts.
import type { Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import type { TripPlan } from '../src/api/types'
import { openMeteoBody, type FakeWeather } from '../src/test/openMeteoBody'
import { threeRoutes } from '../src/test/plan'

const RISK_RULES: unknown = JSON.parse(
  readFileSync(
    new URL('../src/test/fixtures/risk-rules.json', import.meta.url),
    'utf8',
  ),
)
// A street map with nothing but a background, so the map loads without tiles.
const PLAIN_STYLE = {
  version: 8,
  sources: {},
  layers: [
    {
      id: 'background',
      type: 'background',
      paint: { 'background-color': '#eef0f2' },
    },
  ],
}
const GRID_SPACING_MI = 20

// A front of 38 mph wind moves east over the corridor, Severe for the 42,000 lb load.
const windyFront: FakeWeather = (_lat, lon, hourMs) => {
  const hours = (hourMs - Date.parse('2026-12-17T15:00:00Z')) / 3_600_000
  const frontLon = -112 + hours * 0.5
  return Math.abs(lon - frontLon) < 0.4 ? { wind_speed_10m: 38 } : {}
}

// tripPlan is the three-route test plan with an even corridor grid around its routes.
export function tripPlan(): TripPlan {
  const plan = threeRoutes()
  const points: [number, number][] = []
  for (let lat = 40.3; lat <= 41.2; lat += 0.29) {
    for (let lon = -112.2; lon <= -109.4; lon += 0.38) {
      points.push([Number(lon.toFixed(4)), Number(lat.toFixed(4))])
    }
  }
  plan.corridor_grid = { spacing_mi: GRID_SPACING_MI, points }
  return plan
}

interface MockOptions {
  basemap?: boolean // false makes the street map's style fail to load
}

// mockServices answers every request the app makes off the page's own server.
// It returns the outside requests nothing expected, which a test should find empty.
export async function mockServices(
  page: Page,
  { basemap = true }: MockOptions = {},
): Promise<string[]> {
  const unexpected: string[] = []
  await page.route(
    (url) => url.hostname !== 'localhost',
    (route) => {
      unexpected.push(route.request().url())
      return route.abort()
    },
  )
  await page.route('https://fonts.googleapis.com/**', (route) =>
    route.fulfill({ contentType: 'text/css', body: '' }),
  )
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    basemap ? route.fulfill({ json: PLAIN_STYLE }) : route.abort(),
  )
  await page.route('https://api.open-meteo.com/**', (route) =>
    route.fulfill({
      json: openMeteoBody(new URL(route.request().url()), windyFront),
    }),
  )
  await page.route('**/api/health', (route) =>
    route.fulfill({ json: { status: 'ok' } }),
  )
  await page.route('**/api/risk-rules', (route) =>
    route.fulfill({ json: RISK_RULES }),
  )
  await page.route('**/api/trips/plan', (route) =>
    route.fulfill({ json: tripPlan() }),
  )
  return unexpected
}

// pageErrors collects console errors and uncaught exceptions as the page runs.
export function pageErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('pageerror', (error) => errors.push(error.message))
  return errors
}
