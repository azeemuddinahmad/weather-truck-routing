import type { Checkpoint, RestStop } from '../api/types'
import { formatClock, formatRate, formatSpeed } from '../format'
import { riskColor, riskLabel } from '../risk/scale'
import { Stat } from '../ui'
import { restStopTitle } from './restStops'

// CheckpointDetails is a checkpoint's popup: when the truck gets there and what it meets.
export function CheckpointDetails({ checkpoint }: { checkpoint: Checkpoint }) {
  const { weather, level } = checkpoint
  return (
    <div className="map-popup">
      <div className="map-popup__head">
        <h3>Mile {Math.round(checkpoint.mile)}</h3>
        <span
          className="level-chip"
          style={{ backgroundColor: riskColor(level) }}
        >
          {riskLabel(level)}
        </span>
      </div>
      <p className="map-popup__reason">{checkpoint.reason}</p>
      <dl className="map-popup__readings">
        <Stat
          className="reading"
          term="ETA"
          value={formatClock(checkpoint.eta, { zone: true })}
        />
        <Stat
          className="reading"
          term="Wind"
          value={formatSpeed(weather?.wind_mph ?? null)}
        />
        <Stat
          className="reading"
          term="Gust"
          value={formatSpeed(weather?.gust_mph ?? null)}
        />
        <Stat
          className="reading"
          term="Rain"
          value={formatRate(weather?.rain_in_hr ?? null)}
        />
        <Stat
          className="reading"
          term="Snow"
          value={formatRate(weather?.snow_in_hr ?? null)}
        />
      </dl>
    </div>
  )
}

// RestStopDetails is a rest stop's popup: where and when the driver stops.
export function RestStopDetails({ stop }: { stop: RestStop }) {
  return (
    <div className="map-popup">
      <div className="map-popup__head">
        <h3>{restStopTitle(stop)}</h3>
      </div>
      <dl className="map-popup__readings">
        <Stat
          className="reading"
          term="Where"
          value={`Mile ${Math.round(stop.mile)}`}
        />
        <Stat
          className="reading"
          term="Starts"
          value={formatClock(stop.start, { zone: true })}
        />
        <Stat
          className="reading"
          term="Ends"
          value={formatClock(stop.end, { zone: true })}
        />
      </dl>
    </div>
  )
}
