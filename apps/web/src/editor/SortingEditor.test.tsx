// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SortingEditor } from './SortingEditor'

function editor(invalid = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}>
    <SortingEditor initial={{ algorithm: 'bubble-sort', values: '9,2,9' }} sharedLinkInvalid={invalid} />
  </QueryClientProvider>)
  return userEvent.setup()
}

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('array editor', () => {
  it('adds and removes inputs with focus recovery', async () => {
    const user = editor()
    await user.click(screen.getByRole('button', { name: 'Add' }))
    const input = screen.getByRole('textbox', { name: 'Element 4' })
    await waitFor(() => expect(document.activeElement).toBe(input))
    expect((screen.getByRole('button', { name: 'Sort' }) as HTMLButtonElement).disabled).toBe(true)
    await user.type(input, '999')
    expect((screen.getByRole('button', { name: 'Sort' }) as HTMLButtonElement).disabled).toBe(false)
    await user.click(screen.getByRole('button', { name: 'Remove element 4' }))
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Element 3' })))
  })

  it('moves duplicate values independently and keeps the previous video', async () => {
    const user = editor()
    const before = screen.getByRole('region', { name: 'Animation' }).querySelector('video')
    await user.click(screen.getByRole('button', { name: 'Move element 2 left' }))
    expect((screen.getByRole('textbox', { name: 'Element 1' }) as HTMLInputElement).value).toBe('2')
    expect((screen.getByRole('textbox', { name: 'Element 2' }) as HTMLInputElement).value).toBe('9')
    expect(screen.getByRole('region', { name: 'Animation' }).querySelector('video')).toBe(before)
    expect(screen.getByText(/Inputs changed/)).toBeTruthy()
  })

  it('restores an example after clearing and announces an invalid URL', async () => {
    const user = editor(true)
    expect(screen.getByText(/invalid array/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Clear' }))
    expect(screen.queryAllByRole('textbox')).toHaveLength(0)
    await user.selectOptions(screen.getByLabelText('Sorting algorithm'), 'insertion-sort')
    await user.click(screen.getByRole('button', { name: 'Use example' }))
    expect(screen.queryAllByRole('textbox')).toHaveLength(5)
    expect(screen.getByRole('region', { name: 'Animation' }).querySelector('video')?.getAttribute('src'))
      .toBe('/examples/insertion-sort.mp4')
  })

  it('keeps a pending submission active while the example is restored', async () => {
    const fetch = vi.fn(() => new Promise<Response>(() => {}))
    vi.stubGlobal('fetch', fetch)
    const user = editor()
    await user.click(screen.getByRole('button', { name: 'Sort' }))
    expect(fetch).toHaveBeenCalledTimes(1)
    await user.click(screen.getByRole('button', { name: 'Use example' }))
    expect((screen.getByRole('button', { name: 'Submitting…' }) as HTMLButtonElement).disabled).toBe(true)
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})
