import { describe, expect, it } from 'vitest'
import { configurationUrl, parseEditorSearch } from './algorithms'

describe('configuration search parameters', () => {
  it('round-trips ordered integers and duplicates', () => {
    const url = new URL(configurationUrl({ algorithm: 'insertion-sort', values: [2, 9, 2, 0] }, 'https://example.com'))
    expect(parseEditorSearch(Object.fromEntries(url.searchParams))).toEqual({
      algorithm: 'insertion-sort', values: '2,9,2,0', invalid: false,
    })
  })

  it.each(['1,2.5', '-1,1', '1,', '1,1000', '1'])('recovers from invalid input %s', values => {
    expect(parseEditorSearch({ algorithm: 'bubble-sort', values }).invalid).toBe(true)
  })
})
