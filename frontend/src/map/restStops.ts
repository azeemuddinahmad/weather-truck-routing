// Names for the driving schedule's rest stops.
import type { RestStop } from '../api/types'
import { formatDuration } from '../format'

const KIND_TITLE: Record<RestStop['kind'], string> = {
  break: 'Break',
  off_duty: 'Off-duty rest',
}

// restStopTitle names a stop's kind, e.g. "Off-duty rest".
export function restStopTitle(stop: RestStop): string {
  return KIND_TITLE[stop.kind]
}

// describeRestStop says how long a stop lasts and where, e.g. "30 min break at mile 50".
export function describeRestStop(stop: RestStop): string {
  const seconds = (Date.parse(stop.end) - Date.parse(stop.start)) / 1000
  return `${formatDuration(seconds)} ${KIND_TITLE[stop.kind].toLowerCase()} at mile ${Math.round(stop.mile)}`
}
