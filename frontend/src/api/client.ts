// Calls to the Django API, with its error bodies turned into messages a driver can act on.
import type { Place, TripPlan, TripRequest } from './types'

const UNREACHABLE =
  "Can't reach the server. Check your connection and try again."
const CHECK_FIELDS = 'Check the highlighted fields.'
const UNREADABLE = "The server's answer couldn't be read. Try again."

// ApiError is a failed call: a message for the user, plus one per invalid request field.
export class ApiError extends Error {
  readonly fieldErrors: Readonly<Record<string, string>>

  constructor(message: string, fieldErrors: Record<string, string> = {}) {
    super(message)
    this.name = 'ApiError'
    this.fieldErrors = fieldErrors
  }
}

// warmUp pings the API so a cold serverless Django starts before the first real call.
export function warmUp(): void {
  fetch('/api/health').catch(() => {})
}

// suggestPlaces returns US places matching the text typed so far.
export async function suggestPlaces(
  query: string,
  signal?: AbortSignal,
): Promise<Place[]> {
  const params = new URLSearchParams({ q: query })
  const body = await call<{ results: Place[] }>(
    `/api/places/suggest?${params}`,
    { signal },
  )
  return body.results
}

// planTrip asks for up to 3 checked and ranked routes.
export function planTrip(
  trip: TripRequest,
  signal?: AbortSignal,
): Promise<TripPlan> {
  return call<TripPlan>('/api/trips/plan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(trip),
    signal,
  })
}

async function call<T>(url: string, init: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(url, init)
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError')
      throw error
    throw new ApiError(UNREACHABLE)
  }
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) throw toApiError(response.status, body)
  if (body === null) throw new ApiError(UNREADABLE)
  return body as T
}

function toApiError(status: number, body: unknown): ApiError {
  if (isRecord(body) && typeof body.error === 'string')
    return new ApiError(body.error)
  if (status === 400 && isRecord(body)) {
    const { non_field_errors: formErrors, ...fields } = body
    const formError = firstMessage(formErrors)
    const fieldErrors: Record<string, string> = {}
    for (const [field, errors] of Object.entries(fields)) {
      const message = firstMessage(errors)
      if (message) fieldErrors[field] = message
    }
    return new ApiError(formError ?? CHECK_FIELDS, fieldErrors)
  }
  return new ApiError(`The server answered ${status}. Try again.`)
}

// DRF sends a list of messages per field, or an object of them for a nested field.
function firstMessage(errors: unknown): string | undefined {
  if (typeof errors === 'string') return errors
  if (Array.isArray(errors)) return firstMessage(errors[0])
  if (isRecord(errors)) return firstMessage(Object.values(errors)[0])
  return undefined
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
