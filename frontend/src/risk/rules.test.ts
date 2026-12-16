import { afterEach, describe, expect, it, vi } from 'vitest'
import recordedRules from '../test/fixtures/risk-rules.json'
import { fetchRiskRules } from './rules'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('fetchRiskRules', () => {
  it('returns the table served by the API', async () => {
    const fetchMock = vi.fn(async () => Response.json(recordedRules))
    vi.stubGlobal('fetch', fetchMock)

    await expect(fetchRiskRules()).resolves.toEqual(recordedRules)
    expect(fetchMock).toHaveBeenCalledWith('/api/risk-rules', {
      signal: undefined,
    })
  })

  it('rejects when the API answers with an error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ error: 'down' }, { status: 503 })),
    )

    await expect(fetchRiskRules()).rejects.toThrow(
      'Risk rules request failed (503)',
    )
  })
})
