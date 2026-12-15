import { z } from 'zod'
import contract from '../render-v1.json' with { type: 'json' }

export { contract }
export const algorithmSchema = z.enum(contract.algorithms as [
  'bubble-sort', 'selection-sort', 'insertion-sort',
])
export const valueSchema = z.int().min(contract.minValue).max(contract.maxValue)
export const renderInputSchema = z.strictObject({
  algorithm: algorithmSchema,
  values: z.array(valueSchema).min(contract.minItems).max(contract.maxItems),
})
export const profileSchema = z.enum(['hd', 'sd'])
export type RenderInput = z.infer<typeof renderInputSchema>
export type Algorithm = RenderInput['algorithm']
export type Profile = z.infer<typeof profileSchema>

const base = z.object({ requestId: z.uuid(), cached: z.boolean() })
export const renderStatusSchema = z.discriminatedUnion('state', [
  base.extend({ state: z.literal('queued'), jobsAhead: z.int().nonnegative() }),
  base.extend({ state: z.literal('rendering') }),
  base.extend({ state: z.literal('ready'), videoUrl: z.string().regex(/^\/(videos|examples)\/[\w-]+\.mp4$/), expiresAt: z.iso.datetime().nullable() }),
  base.extend({
    state: z.enum(['cancelled', 'expired', 'failed', 'timed_out']),
    error: z.object({ code: z.string(), message: z.string(), retryable: z.boolean() }),
  }),
])
export type RenderStatus = z.infer<typeof renderStatusSchema>
export const isPending = (state: RenderStatus['state']) => state === 'queued' || state === 'rendering'
