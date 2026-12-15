import { describe, expect, it } from 'vitest'
import { renderInputSchema } from './index.ts'
import fixtures from '../fixtures.json' with { type: 'json' }

describe('shared input fixtures', () => {
  it('accepts valid payloads unchanged', () => {
    for (const input of fixtures.valid) expect(renderInputSchema.parse(input)).toEqual(input)
  })

  it('rejects invalid payloads', () => {
    for (const input of fixtures.invalid) expect(renderInputSchema.safeParse(input).success).toBe(false)
  })
})
