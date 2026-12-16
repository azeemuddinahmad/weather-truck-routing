import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { suggestPlaces } from '../api/client'
import type { Place } from '../api/types'
import type { PlaceDraft } from './validation'

const DEBOUNCE_MS = 250
const MIN_QUERY = 2 // the API's shortest query

type Suggestions =
  | { status: 'closed' }
  | { status: 'loading' }
  | { status: 'ready'; places: Place[] }
  | { status: 'failed'; message: string }

interface PlaceFieldProps {
  id: string
  label: string
  value: PlaceDraft
  onChange: (value: PlaceDraft) => void
  error?: string
  placeholder?: string
}

// PlaceField is a combobox suggesting US places as the user types; only a picked one counts.
export function PlaceField({
  id,
  label,
  value,
  onChange,
  error,
  placeholder,
}: PlaceFieldProps) {
  const [suggestions, setSuggestions] = useState<Suggestions>({
    status: 'closed',
  })
  const [active, setActive] = useState(-1)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const request = useRef<AbortController>(undefined)

  useEffect(
    () => () => {
      clearTimeout(timer.current)
      request.current?.abort()
    },
    [],
  )

  function cancelSearch() {
    clearTimeout(timer.current)
    request.current?.abort()
  }

  function search(text: string) {
    cancelSearch()
    setActive(-1)
    if (text.trim().length < MIN_QUERY) {
      setSuggestions({ status: 'closed' })
      return
    }
    timer.current = setTimeout(async () => {
      const controller = new AbortController()
      request.current = controller
      setSuggestions({ status: 'loading' })
      try {
        const places = await suggestPlaces(text.trim(), controller.signal)
        setSuggestions({ status: 'ready', places })
      } catch (caught) {
        if (controller.signal.aborted) return
        const message =
          caught instanceof Error ? caught.message : 'Suggestions failed.'
        setSuggestions({ status: 'failed', message })
      }
    }, DEBOUNCE_MS)
  }

  function close() {
    cancelSearch()
    setSuggestions({ status: 'closed' })
    setActive(-1)
  }

  function pick(place: Place) {
    close()
    onChange({ text: place.label, place })
  }

  const places = suggestions.status === 'ready' ? suggestions.places : []
  const open = places.length > 0
  const note = noteFor(suggestions)
  const listId = `${id}-suggestions`
  const errorId = `${id}-error`
  const optionId = (i: number) => `${id}-option-${i}`

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      close()
    } else if (event.key === 'ArrowDown' && places.length > 0) {
      event.preventDefault()
      setActive((i) => (i + 1) % places.length)
    } else if (event.key === 'ArrowUp' && places.length > 0) {
      event.preventDefault()
      setActive((i) => (i <= 0 ? places.length - 1 : i - 1))
    } else if (event.key === 'Enter' && open && places[active]) {
      event.preventDefault()
      pick(places[active])
    }
  }

  return (
    <div className="field place-field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="text"
        role="combobox"
        autoComplete="off"
        spellCheck={false}
        placeholder={placeholder}
        value={value.text}
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={active >= 0 ? optionId(active) : undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        onChange={(event) => {
          onChange({ text: event.target.value, place: null })
          search(event.target.value)
        }}
        onKeyDown={onKeyDown}
        onBlur={close}
      />
      {places.length > 0 && (
        <ul
          id={listId}
          role="listbox"
          aria-label={`${label} suggestions`}
          className="place-field__popover"
        >
          {places.map((place, i) => (
            <li
              key={`${place.label}-${place.lat}-${place.lon}`}
              id={optionId(i)}
              role="option"
              aria-selected={i === active}
              // mousedown, unlike click, lands before the input's blur closes the list.
              onMouseDown={(event) => {
                event.preventDefault()
                pick(place)
              }}
            >
              {place.label}
            </li>
          ))}
        </ul>
      )}
      {/* Always in the page: screen readers skip live regions that arrive with their text. */}
      <p role="status" className="place-field__note">
        {note}
      </p>
      {error && (
        <p id={errorId} className="field__error">
          {error}
        </p>
      )}
    </div>
  )
}

function noteFor(suggestions: Suggestions): string | null {
  switch (suggestions.status) {
    case 'loading':
      return 'Searching…'
    case 'ready':
      return suggestions.places.length === 0 ? 'No matching US places' : null
    case 'failed':
      return suggestions.message
    default:
      return null
  }
}
