import { useState, type FormEvent } from 'react'
import type { TripRequest } from '../api/types'
import { formatPounds } from '../format'
import { EXAMPLE_TRIPS, type ExampleTrip } from './examples'
import { PlaceField } from './PlaceField'
import {
  departureLimits,
  INTERVALS,
  MAX_LOAD_LB,
  nextFullHour,
  toLocalInput,
  validateTrip,
  type TripDraft,
  type TripErrors,
  type TripField,
} from './validation'

interface TripFormProps {
  onPlan: (trip: TripRequest) => void
  busy: boolean // a plan is under way
  serverErrors?: Readonly<Record<string, string>> // the API's errors for the last trip sent
  replan?: boolean // a trip is shown or on its way, so a new interval plans it again
  now?: () => Date
}

// TripForm collects a trip, validates it as the API would, and offers example trips.
export function TripForm({
  onPlan,
  busy,
  serverErrors = {},
  replan = false,
  now = () => new Date(),
}: TripFormProps) {
  const [draft, setDraft] = useState<TripDraft>(() => ({
    origin: { text: '', place: null },
    destination: { text: '', place: null },
    departure: toLocalInput(nextFullHour(now())),
    load_lb: '',
    interval: 25,
  }))
  const [errors, setErrors] = useState<TripErrors>({})
  // Fields edited since the last submit no longer show the server's errors.
  const [edited, setEdited] = useState<ReadonlySet<TripField>>(new Set())
  const limits = departureLimits(now())

  function update<K extends TripField>(field: K, value: TripDraft[K]) {
    setDraft((current) => ({ ...current, [field]: value }))
    setErrors((current) => {
      const next = { ...current }
      delete next[field]
      return next
    })
    setEdited((current) => new Set(current).add(field))
  }

  function plan(next: TripDraft) {
    const result = validateTrip(next, now())
    if (!result.ok) {
      setErrors(result.errors)
      return
    }
    setErrors({})
    setEdited(new Set())
    onPlan(result.trip)
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    plan(draft)
  }

  function pickInterval(interval: TripDraft['interval']) {
    const next = { ...draft, interval }
    setDraft(next)
    if (replan) plan(next)
  }

  function planExample(example: ExampleTrip) {
    const next: TripDraft = {
      origin: { text: example.origin.label, place: example.origin },
      destination: {
        text: example.destination.label,
        place: example.destination,
      },
      departure: toLocalInput(nextFullHour(now())),
      load_lb: String(example.loadLb),
      interval: example.interval,
    }
    setDraft(next)
    plan(next)
  }

  function errorFor(field: TripField): string | undefined {
    return (
      errors[field] ?? (edited.has(field) ? undefined : serverErrors[field])
    )
  }

  const departureError = errorFor('departure')
  const loadError = errorFor('load_lb')

  return (
    <form className="trip-form" onSubmit={onSubmit} noValidate>
      <PlaceField
        id="origin"
        label="Origin"
        placeholder="City, state or address"
        value={draft.origin}
        onChange={(value) => update('origin', value)}
        error={errorFor('origin')}
      />
      <PlaceField
        id="destination"
        label="Destination"
        placeholder="City, state or address"
        value={draft.destination}
        onChange={(value) => update('destination', value)}
        error={errorFor('destination')}
      />

      <div className="trip-form__row">
        <div className="field">
          <label htmlFor="departure">Departure</label>
          <input
            id="departure"
            type="datetime-local"
            value={draft.departure}
            min={limits.min}
            max={limits.max}
            aria-invalid={departureError ? true : undefined}
            aria-describedby={departureError ? 'departure-error' : undefined}
            onChange={(event) => update('departure', event.target.value)}
          />
          {departureError && (
            <p id="departure-error" className="field__error">
              {departureError}
            </p>
          )}
        </div>
        <div className="field field--narrow">
          <label htmlFor="load">Load (lb)</label>
          <input
            id="load"
            type="number"
            inputMode="numeric"
            min={0}
            max={MAX_LOAD_LB}
            step={500}
            placeholder="42000"
            value={draft.load_lb}
            aria-invalid={loadError ? true : undefined}
            aria-describedby={loadError ? 'load-error' : 'load-hint'}
            onChange={(event) => update('load_lb', event.target.value)}
          />
          {loadError ? (
            <p id="load-error" className="field__error">
              {loadError}
            </p>
          ) : (
            <p id="load-hint" className="field__hint">
              Up to {formatPounds(MAX_LOAD_LB)}
            </p>
          )}
        </div>
      </div>

      <fieldset className="field segmented">
        <legend>Check the weather every</legend>
        <div className="segmented__options">
          {INTERVALS.map((miles) => (
            <label key={miles} className="segmented__option">
              <input
                type="radio"
                name="interval"
                value={miles}
                checked={draft.interval === miles}
                onChange={() => pickInterval(miles)}
              />
              <span>{miles} mi</span>
            </label>
          ))}
        </div>
      </fieldset>

      <button type="submit" className="button button--primary" disabled={busy}>
        {busy ? 'Planning…' : 'Plan routes'}
      </button>

      <div role="group" aria-labelledby="examples-label" className="examples">
        <p id="examples-label" className="examples__label">
          Example trips
        </p>
        {EXAMPLE_TRIPS.map((example) => (
          <button
            key={example.name}
            type="button"
            className="example"
            disabled={busy}
            onClick={() => planExample(example)}
          >
            <span className="example__route">
              {shortName(example.origin.label)} →{' '}
              {shortName(example.destination.label)}
            </span>
            <span className="example__detail">
              {example.name}, {formatPounds(example.loadLb)}
            </span>
          </button>
        ))}
      </div>
    </form>
  )
}

// shortName drops the state from a "City, ST" label.
function shortName(label: string): string {
  return label.split(',')[0]
}
