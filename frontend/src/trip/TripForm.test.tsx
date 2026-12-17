import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TripForm } from './TripForm'

// Vitest runs with TZ=UTC, so the form's local times are UTC.
const NOW = new Date('2026-12-17T14:20:00Z')
const now = () => NOW

const SUGGESTIONS: Record<string, { label: string; lat: number; lon: number }> =
  {
    Chicago: { label: 'Chicago, IL', lat: 41.8781, lon: -87.6298 },
    Denver: { label: 'Denver, CO', lat: 39.7392, lon: -104.9903 },
  }

function stubSuggestions() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const q = new URL(url, 'http://localhost').searchParams.get('q') ?? ''
      return Response.json({ results: [SUGGESTIONS[q]].filter(Boolean) })
    }),
  )
}

async function pickPlace(field: string, text: string) {
  fireEvent.change(screen.getByRole('combobox', { name: field }), {
    target: { value: text },
  })
  fireEvent.mouseDown(
    await screen.findByRole('option', { name: SUGGESTIONS[text].label }),
  )
}

function submit() {
  fireEvent.click(screen.getByRole('button', { name: 'Plan routes' }))
}

function planExample() {
  const examples = screen.getByRole('group', { name: 'Example trips' })
  fireEvent.click(
    within(examples).getByRole('button', { name: /Salt Lake City.*Cheyenne/ }),
  )
}

function pickInterval(miles: number) {
  fireEvent.click(screen.getByRole('radio', { name: `${miles} mi` }))
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('TripForm', () => {
  it('starts at the next full hour with checkpoints every 25 miles', () => {
    render(<TripForm onPlan={vi.fn()} busy={false} now={now} />)

    expect(screen.getByLabelText('Departure')).toHaveValue('2026-12-17T15:00')
    expect(screen.getByLabelText('Load (lb)')).toHaveValue(null)
    expect(screen.getByRole('radio', { name: '25 mi' })).toBeChecked()
  })

  it('explains every invalid field and does not plan', () => {
    const onPlan = vi.fn()
    render(<TripForm onPlan={onPlan} busy={false} now={now} />)

    submit()

    expect(
      screen.getByRole('combobox', { name: 'Origin' }),
    ).toHaveAccessibleDescription('Enter an origin.')
    expect(
      screen.getByRole('combobox', { name: 'Destination' }),
    ).toHaveAccessibleDescription('Enter a destination.')
    expect(screen.getByLabelText('Load (lb)')).toHaveAccessibleDescription(
      'Enter the load in pounds.',
    )
    expect(onPlan).not.toHaveBeenCalled()
  })

  it('rejects a load over 45,000 lb', () => {
    render(<TripForm onPlan={vi.fn()} busy={false} now={now} />)

    fireEvent.change(screen.getByLabelText('Load (lb)'), {
      target: { value: '45001' },
    })
    submit()

    expect(
      screen.getByText('Load must be between 0 and 45,000 lb.'),
    ).toBeInTheDocument()
  })

  it('clears a field’s error once it is edited', () => {
    render(<TripForm onPlan={vi.fn()} busy={false} now={now} />)

    submit()
    fireEvent.change(screen.getByLabelText('Load (lb)'), {
      target: { value: '10000' },
    })

    expect(
      screen.queryByText('Enter the load in pounds.'),
    ).not.toBeInTheDocument()
  })

  it('plans the trip once every field is valid', async () => {
    stubSuggestions()
    const onPlan = vi.fn()
    render(<TripForm onPlan={onPlan} busy={false} now={now} />)

    await pickPlace('Origin', 'Chicago')
    await pickPlace('Destination', 'Denver')
    fireEvent.change(screen.getByLabelText('Departure'), {
      target: { value: '2026-12-18T06:30' },
    })
    fireEvent.change(screen.getByLabelText('Load (lb)'), {
      target: { value: '42000' },
    })
    fireEvent.click(screen.getByRole('radio', { name: '50 mi' }))
    submit()

    expect(onPlan).toHaveBeenCalledWith({
      origin: SUGGESTIONS.Chicago,
      destination: SUGGESTIONS.Denver,
      departure: '2026-12-18T06:30:00.000Z',
      load_lb: 42_000,
      interval_mi: 50,
    })
  })

  it('fills and plans an example trip in one click', () => {
    const onPlan = vi.fn()
    render(<TripForm onPlan={onPlan} busy={false} now={now} />)

    const examples = screen.getByRole('group', { name: 'Example trips' })
    fireEvent.click(
      within(examples).getByRole('button', {
        name: /Salt Lake City.*Cheyenne/,
      }),
    )

    expect(onPlan).toHaveBeenCalledWith({
      origin: { label: 'Salt Lake City, UT', lat: 40.7608, lon: -111.891 },
      destination: { label: 'Cheyenne, WY', lat: 41.14, lon: -104.8202 },
      departure: '2026-12-17T15:00:00.000Z',
      load_lb: 42_000,
      interval_mi: 25,
    })
    expect(screen.getByRole('combobox', { name: 'Origin' })).toHaveValue(
      'Salt Lake City, UT',
    )
    expect(screen.getByLabelText('Load (lb)')).toHaveValue(42_000)
  })

  it('blocks planning while a plan is under way', () => {
    render(<TripForm onPlan={vi.fn()} busy now={now} />)

    expect(screen.getByRole('button', { name: 'Planning…' })).toBeDisabled()
    const examples = screen.getByRole('group', { name: 'Example trips' })
    within(examples)
      .getAllByRole('button')
      .forEach((button) => expect(button).toBeDisabled())
  })

  describe('interval change', () => {
    const I80 = {
      origin: { label: 'Salt Lake City, UT', lat: 40.7608, lon: -111.891 },
      destination: { label: 'Cheyenne, WY', lat: 41.14, lon: -104.8202 },
      departure: '2026-12-17T15:00:00.000Z',
      load_lb: 42_000,
    }

    it('re-plans a shown trip with the current values', () => {
      const onPlan = vi.fn()
      render(<TripForm onPlan={onPlan} busy={false} now={now} replan />)
      planExample()

      pickInterval(10)

      expect(onPlan).toHaveBeenCalledTimes(2)
      expect(onPlan).toHaveBeenLastCalledWith({ ...I80, interval_mi: 10 })
      expect(screen.getByRole('radio', { name: '10 mi' })).toBeChecked()
    })

    it('re-plans while a plan is under way, so the newest interval wins', () => {
      const onPlan = vi.fn()
      const { rerender } = render(
        <TripForm onPlan={onPlan} busy={false} now={now} replan />,
      )
      planExample()
      rerender(<TripForm onPlan={onPlan} busy now={now} replan />)

      pickInterval(50)

      expect(onPlan).toHaveBeenLastCalledWith({ ...I80, interval_mi: 50 })
    })

    it('sends nothing when no trip is shown', () => {
      const onPlan = vi.fn()
      render(<TripForm onPlan={onPlan} busy={false} now={now} />)

      pickInterval(10)

      expect(onPlan).not.toHaveBeenCalled()
      expect(screen.getByRole('radio', { name: '10 mi' })).toBeChecked()
      expect(screen.queryByText('Enter an origin.')).not.toBeInTheDocument()
    })

    it('shows the usual errors and sends nothing when the form is invalid', () => {
      const onPlan = vi.fn()
      render(<TripForm onPlan={onPlan} busy={false} now={now} replan />)
      planExample()
      fireEvent.change(screen.getByLabelText('Load (lb)'), {
        target: { value: '' },
      })

      pickInterval(50)

      expect(onPlan).toHaveBeenCalledTimes(1)
      expect(screen.getByLabelText('Load (lb)')).toHaveAccessibleDescription(
        'Enter the load in pounds.',
      )
    })
  })

  it("shows the server's errors on their fields", () => {
    render(
      <TripForm
        onPlan={vi.fn()}
        busy={false}
        now={now}
        serverErrors={{ departure: "Departure can't be in the past." }}
      />,
    )

    expect(screen.getByLabelText('Departure')).toHaveAccessibleDescription(
      "Departure can't be in the past.",
    )
  })

  it("keeps a fixed field's server error hidden when the form is still invalid", () => {
    render(
      <TripForm
        onPlan={vi.fn()}
        busy={false}
        now={now}
        serverErrors={{ departure: "Departure can't be in the past." }}
      />,
    )

    fireEvent.change(screen.getByLabelText('Departure'), {
      target: { value: '2026-12-17T18:00' },
    })
    submit()

    expect(
      screen.queryByText("Departure can't be in the past."),
    ).not.toBeInTheDocument()
  })
})
