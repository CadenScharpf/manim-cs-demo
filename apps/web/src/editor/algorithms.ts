import { algorithmSchema, contract, renderInputSchema, type Algorithm, type RenderInput } from '@demo/contracts'

export const algorithms = {
  'bubble-sort': {
    name: 'Bubble Sort',
    description: 'Compare neighboring values and swap them when they’re out of order. Each pass moves the largest remaining value into place.',
    best: 'O(n)', average: 'O(n²)', worst: 'O(n²)', space: 'O(1)', stable: 'Stable',
    pseudocode: [
      'for end from n − 1 down to 1',
      '  swapped ← false',
      '  for j from 0 to end − 1',
      '    if A[j] > A[j + 1]',
      '      swap A[j], A[j + 1]',
      '      swapped ← true',
      '  if not swapped, stop',
    ],
  },
  'selection-sort': {
    name: 'Selection Sort',
    description: 'Find the smallest value in the unsorted portion and move it to the next position from the left.',
    best: 'O(n²)', average: 'O(n²)', worst: 'O(n²)', space: 'O(1)', stable: 'Unstable',
    pseudocode: [
      'for i from 0 to n − 2',
      '  smallest ← i',
      '  for j from i + 1 to n − 1',
      '    if A[j] < A[smallest], smallest ← j',
      '  if smallest ≠ i, swap A[i], A[smallest]',
    ],
  },
  'insertion-sort': {
    name: 'Insertion Sort',
    description: 'Build a sorted prefix from left to right. Move each new value back through its larger neighbors until it fits.',
    best: 'O(n)', average: 'O(n²)', worst: 'O(n²)', space: 'O(1)', stable: 'Stable',
    pseudocode: [
      'for i from 1 to n − 1',
      '  j ← i',
      '  while j > 0 and A[j − 1] > A[j]',
      '    swap A[j − 1], A[j]',
      '    j ← j − 1',
    ],
  },
} satisfies Record<Algorithm, { name: string; description: string; best: string; average: string;
  worst: string; space: string; stable: string; pseudocode: string[] }>

export const defaultAlgorithm: Algorithm = 'bubble-sort'

export function exampleInput(algorithm: Algorithm): RenderInput {
  return { algorithm, values: contract.example.slice() }
}

const digits = /^\d{1,3}$/
export const isTileValue = (value: string) => digits.test(value)
export const numberFromTile = (value: string) => digits.test(value) ? Number(value) : NaN

export function parseEditorSearch(search: Record<string, unknown>): { algorithm: Algorithm; values: string; invalid: boolean } {
  const algorithm = algorithmSchema.safeParse(search.algorithm ?? defaultAlgorithm)
  const raw = search.values ?? contract.example.join(',')
  const values = typeof raw === 'string' ? raw.split(',').map(numberFromTile) : []
  const parsed = renderInputSchema.safeParse({ algorithm: algorithm.data, values })
  if (!parsed.success) {
    return { algorithm: algorithm.data ?? defaultAlgorithm, values: contract.example.join(','), invalid: true }
  }
  return { algorithm: parsed.data.algorithm, values: parsed.data.values.join(','), invalid: false }
}

export function configurationUrl(input: RenderInput, origin: string) {
  const url = new URL('/', origin)
  url.searchParams.set('algorithm', input.algorithm)
  url.searchParams.set('values', input.values.join(','))
  return url.href
}
