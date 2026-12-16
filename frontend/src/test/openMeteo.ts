// Fake Open-Meteo forecast API for Vitest, answering like the live service.
import { vi } from 'vitest'
import { openMeteoBody, type FakeWeather } from './openMeteoBody'

export { openMeteoBody, type FakeHour, type FakeWeather } from './openMeteoBody'

// fakeOpenMeteo is a fetch mock answering every forecast request from `weather`.
export function fakeOpenMeteo(weather?: FakeWeather) {
  return vi.fn<typeof fetch>(async (input) =>
    Response.json(openMeteoBody(new URL(String(input)), weather)),
  )
}

// requestedUrls lists the URLs a fetch mock was called with.
export function requestedUrls(fetchMock: {
  mock: { calls: Parameters<typeof fetch>[] }
}) {
  return fetchMock.mock.calls.map(([input]) => new URL(String(input)))
}
