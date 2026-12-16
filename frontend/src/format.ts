// Display formats: imperial units, and API times (UTC) shown in the browser's zone.
const WHOLE = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })
const CLOCK_PARTS = {
  weekday: 'short',
  hour: 'numeric',
  minute: '2-digit',
} as const
const CLOCK = new Intl.DateTimeFormat('en-US', CLOCK_PARTS)
const HOUR = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  hour: 'numeric',
})
const ZONED_CLOCK = new Intl.DateTimeFormat('en-US', {
  ...CLOCK_PARTS,
  timeZoneName: 'short',
})
const NO_DATA = 'No data'

// formatDuration shows seconds as "9 h 54 min", like the recommendation's reasons.
export function formatDuration(seconds: number): string {
  const minutes = Math.round(seconds / 60)
  const hours = Math.floor(minutes / 60)
  return hours > 0 ? `${hours} h ${minutes % 60} min` : `${minutes} min`
}

// formatMiles shows whole miles, e.g. "1,213 mi".
export function formatMiles(miles: number): string {
  return `${WHOLE.format(miles)} mi`
}

// formatPounds shows a load, e.g. "42,000 lb".
export function formatPounds(pounds: number): string {
  return `${WHOLE.format(pounds)} lb`
}

// formatClock shows an ISO time or epoch ms as a local weekday and time, e.g. "Thu 3:57 AM"
// ("… MST" with zone).
export function formatClock(
  time: string | number,
  { zone = false } = {},
): string {
  return (zone ? ZONED_CLOCK : CLOCK).format(new Date(time)).replace(',', '')
}

// formatHour shows an ISO time or epoch ms as a local weekday and hour, e.g. "Thu 3 PM".
export function formatHour(time: string | number): string {
  return HOUR.format(new Date(time)).replace(',', '')
}

// formatElapsed shows whole minutes as "6 h", "6 h 45 min" or "45 min".
export function formatElapsed(minutes: number): string {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

// formatSpeed shows a wind or gust speed, or that the reading is missing.
export function formatSpeed(mph: number | null): string {
  return mph === null ? NO_DATA : `${mph.toFixed(1)} mph`
}

// formatRate shows a rain or snow rate, or that the reading is missing.
export function formatRate(inchesPerHour: number | null): string {
  return inchesPerHour === null ? NO_DATA : `${inchesPerHour.toFixed(2)} in/hr`
}
