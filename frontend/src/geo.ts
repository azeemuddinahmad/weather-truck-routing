// Great-circle geometry on a spherical Earth, in miles, as the backend's domain/geo.py measures it.

const EARTH_RADIUS_MI = 3958.7613 // mean radius
const RADIANS = Math.PI / 180

// MILES_PER_DEGREE is the length of a degree of latitude, or of longitude at the equator.
export const MILES_PER_DEGREE = EARTH_RADIUS_MI * RADIANS

// LonLat is a position as the API sends it: [longitude, latitude] in degrees.
export type LonLat = [lon: number, lat: number]

// haversineMiles is the great-circle distance between two positions.
export function haversineMiles(
  [lon1, lat1]: LonLat,
  [lon2, lat2]: LonLat,
): number {
  const h =
    Math.sin(((lat2 - lat1) * RADIANS) / 2) ** 2 +
    Math.cos(lat1 * RADIANS) *
      Math.cos(lat2 * RADIANS) *
      Math.sin(((lon2 - lon1) * RADIANS) / 2) ** 2
  return 2 * EARTH_RADIUS_MI * Math.asin(Math.sqrt(Math.min(h, 1)))
}

// mercatorScale is how much Web Mercator stretches distances at `latitude`: 1 / cos(latitude).
export function mercatorScale(latitude: number): number {
  return 1 / Math.cos(latitude * RADIANS)
}
