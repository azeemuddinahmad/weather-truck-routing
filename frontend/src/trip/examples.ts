// One-click example trips, chosen to show different weather risks.
import type { Interval, Place } from '../api/types'

// ExampleTrip is a ready-made trip; it departs at the next full hour.
export interface ExampleTrip {
  name: string // what the trip shows, e.g. "Windy I-80"
  origin: Place
  destination: Place
  loadLb: number
  interval: Interval
}

// EXAMPLE_TRIPS are offered on the form, windy I-80 first.
export const EXAMPLE_TRIPS: readonly ExampleTrip[] = [
  {
    name: 'Windy I-80',
    origin: { label: 'Salt Lake City, UT', lat: 40.7608, lon: -111.891 },
    destination: { label: 'Cheyenne, WY', lat: 41.14, lon: -104.8202 },
    loadLb: 42_000,
    interval: 25,
  },
  {
    name: 'Long haul',
    origin: { label: 'Chicago, IL', lat: 41.8781, lon: -87.6298 },
    destination: { label: 'Denver, CO', lat: 39.7392, lon: -104.9903 },
    loadLb: 42_000,
    interval: 25,
  },
  {
    name: 'Mountain passes',
    origin: { label: 'Seattle, WA', lat: 47.6062, lon: -122.3321 },
    destination: { label: 'Boise, ID', lat: 43.615, lon: -116.2023 },
    loadLb: 30_000,
    interval: 10,
  },
]
