import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Place } from '../api/types'
import { PlaceField } from './PlaceField'
import type { PlaceDraft } from './validation'

const PLACES: Place[] = [
  { label: 'Salt Lake City, UT', lat: 40.7585, lon: -111.8881 },
  { label: 'South Salt Lake, UT', lat: 40.7178, lon: -111.8826 },
]

function stubSuggestions(
  answer: (url: string) => Promise<Response> = async () =>
    Response.json({ results: PLACES }),
) {
  const fetchMock = vi.fn(answer)
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function Harness({
  onChange,
  error,
}: {
  onChange?: (value: PlaceDraft) => void
  error?: string
}) {
  const [value, setValue] = useState<PlaceDraft>({ text: '', place: null })
  return (
    <PlaceField
      id="origin"
      label="Origin"
      value={value}
      error={error}
      onChange={(next) => {
        setValue(next)
        onChange?.(next)
      }}
    />
  )
}

function type(text: string) {
  fireEvent.change(screen.getByRole('combobox', { name: 'Origin' }), {
    target: { value: text },
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('PlaceField', () => {
  it('suggests places once typing pauses', async () => {
    const fetchMock = stubSuggestions()
    render(<Harness />)

    type('Sa')
    type('Salt')
    type('Salt L')

    expect(
      await screen.findByRole('option', { name: 'Salt Lake City, UT' }),
    ).toBeInTheDocument()
    expect(screen.getAllByRole('option')).toHaveLength(2)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe('/api/places/suggest?q=Salt+L')
    expect(screen.getByRole('combobox')).toHaveAttribute(
      'aria-expanded',
      'true',
    )
  })

  it('does not search for fewer than 2 characters', () => {
    const fetchMock = stubSuggestions()
    render(<Harness />)

    vi.useFakeTimers()
    type('S')
    vi.advanceTimersByTime(1000)
    vi.useRealTimers()

    expect(fetchMock).not.toHaveBeenCalled()
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('reports the picked place and closes the list', async () => {
    stubSuggestions()
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)

    type('Salt')
    fireEvent.mouseDown(
      await screen.findByRole('option', { name: 'South Salt Lake, UT' }),
    )

    expect(onChange).toHaveBeenLastCalledWith({
      text: 'South Salt Lake, UT',
      place: PLACES[1],
    })
    expect(screen.getByRole('combobox')).toHaveValue('South Salt Lake, UT')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('picks with the arrow keys and Enter', async () => {
    stubSuggestions()
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)

    type('Salt')
    await screen.findAllByRole('option')
    const input = screen.getByRole('combobox')
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'ArrowDown' })

    expect(
      screen.getByRole('option', { name: 'South Salt Lake, UT' }),
    ).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onChange).toHaveBeenLastCalledWith({
      text: 'South Salt Lake, UT',
      place: PLACES[1],
    })
  })

  it('points at no option once the list closes', async () => {
    stubSuggestions()
    render(<Harness />)

    type('Salt')
    await screen.findAllByRole('option')
    const input = screen.getByRole('combobox')
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'Enter' })

    expect(input).not.toHaveAttribute('aria-activedescendant')
  })

  it('keeps its status region in place for screen readers', async () => {
    stubSuggestions(async () => Response.json({ results: [] }))
    render(<Harness />)
    const status = screen.getByRole('status')

    type('Zzyzx Q')

    await waitFor(() =>
      expect(status).toHaveTextContent('No matching US places'),
    )
  })

  it('clears the picked place when the text changes', async () => {
    stubSuggestions()
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)

    type('Salt')
    fireEvent.mouseDown(
      await screen.findByRole('option', { name: 'Salt Lake City, UT' }),
    )
    type('Salt Lake Cit')

    expect(onChange).toHaveBeenLastCalledWith({
      text: 'Salt Lake Cit',
      place: null,
    })
  })

  it('says when no place matches', async () => {
    stubSuggestions(async () => Response.json({ results: [] }))
    render(<Harness />)

    type('Zzyzx Q')

    expect(await screen.findByText('No matching US places')).toBeInTheDocument()
  })

  it('says when suggestions are unavailable', async () => {
    stubSuggestions(async () =>
      Response.json(
        { error: 'TomTom is unavailable; try again later.' },
        { status: 502 },
      ),
    )
    render(<Harness />)

    type('Salt')

    expect(
      await screen.findByText('TomTom is unavailable; try again later.'),
    ).toBeInTheDocument()
  })

  it('shows its error and marks the input invalid', () => {
    render(<Harness error="Enter an origin." />)

    const input = screen.getByRole('combobox', { name: 'Origin' })
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAccessibleDescription('Enter an origin.')
  })

  it('closes the list on Escape', async () => {
    stubSuggestions()
    render(<Harness />)

    type('Salt')
    await screen.findAllByRole('option')
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Escape' })

    await waitFor(() =>
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument(),
    )
  })
})
