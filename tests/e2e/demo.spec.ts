import { expect, test } from '@playwright/test'
import { randomInt } from 'node:crypto'

test('plays the example, edits and shares an array without submitting', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  let jobs = 0
  page.on('request', request => {
    if (request.method() === 'POST' && request.url().includes('/api/v1/renders')) jobs += 1
  })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Sorting Visualizer.' })).toBeVisible()
  const video = page.locator('video')
  await expect.poll(() => video.evaluate(v => v.readyState)).toBeGreaterThan(0)
  await page.getByRole('button', { name: 'Move element 2 left' }).click()
  await expect(page.getByRole('textbox', { name: 'Element 1', exact: true })).toHaveValue('17')
  const grip = page.getByRole('button', { name: 'Reorder element 1', exact: true })
  const before = await grip.boundingBox()
  const after = await page.getByRole('textbox', { name: 'Element 3', exact: true }).boundingBox()
  if (!before || !after) throw new Error('Missing drag targets')
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2)
  await page.mouse.down()
  await page.mouse.move(after.x + after.width / 2, after.y + after.height / 2, { steps: 15 })
  await page.mouse.up()
  await expect(page.getByRole('textbox', { name: 'Element 3', exact: true })).toHaveValue('17')
  const shareLink = page.getByRole('textbox', { name: 'Share link' })
  const copied = page.getByRole('status').filter({ hasText: 'Link copied.' })
  await expect(async () => {
    await page.getByRole('button', { name: 'Copy link' }).click()
    await expect(copied.or(shareLink)).toBeVisible({ timeout: 1000 })
  }).toPass({ timeout: 5000 })
  const shared = await page.evaluate(() =>
    document.querySelector<HTMLInputElement>('[aria-label="Share link"]')?.value ?? navigator.clipboard.readText(),
  )
  await page.goto(shared)
  await expect(page.getByRole('textbox', { name: 'Element 3', exact: true })).toHaveValue('17')
  await expect(page.getByText(/Inputs changed/)).toBeVisible()
  expect(jobs).toBe(0)
  await page.goto('/?algorithm=bubble-sort&values=9,1000')
  await expect(page.getByText(/invalid array/)).toBeVisible()
})

test('renders custom input, keeps it while editing and downloads the result', async ({ page }) => {
  const base = randomInt(600, 1000)
  const values = [base, randomInt(200, 500), base, randomInt(0, 100), randomInt(1, 100)]
  await page.goto('/?algorithm=insertion-sort&values=' + values.join(','))
  await page.getByRole('button', { name: 'Sort', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Cancel render' })).toBeVisible()
  await page.getByRole('textbox', { name: 'Element 1', exact: true }).fill('330')
  const video = page.locator('video')
  await expect(video).toHaveAttribute('src', /^\/videos\//, { timeout: 75_000 })
  await expect.poll(() => video.evaluate(v => v.readyState)).toBeGreaterThan(0)
  await expect(page.getByText('[' + values.join(', ') + ']')).toBeVisible()
  await expect(page.getByText(/Inputs changed/)).toBeVisible()
  const downloaded = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download MP4' }).click()
  expect((await downloaded).suggestedFilename()).toBe('insertion-sort.mp4')
})

test('cancels pending work and keeps the example available', async ({ page }) => {
  await page.goto('/?algorithm=bubble-sort&values=933,812,791,619,519,486,348,211')
  await page.getByRole('button', { name: 'Sort', exact: true }).click()
  await page.getByRole('button', { name: 'Cancel render' }).click()
  await expect(page.getByText('Render cancelled.', { exact: true })).toBeVisible()
  await expect(page.locator('video')).toHaveAttribute('src', '/examples/bubble-sort.mp4')
  await expect(page.getByRole('button', { name: 'Sort', exact: true })).toBeEnabled()
})

test('recovers from a temporary error and fits eight tiles on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 })
  await page.goto('/?algorithm=selection-sort&values=999,0,9,10,100,15,20,28')
  await expect(page.getByRole('textbox')).toHaveCount(8)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
  let submissions = 0
  await page.route('**/api/v1/renders', async route => {
    submissions += 1
    if (submissions === 1) return route.fulfill({
      status: 503, json: { error: { message: 'The render queue is full. Try again shortly.' } },
    })
    await route.fulfill({ status: 200, json: {
      requestId: '35af003a-048d-4458-9bfd-546715120660', state: 'ready', cached: true,
      videoUrl: '/examples/bubble-sort.mp4', expiresAt: null,
    } })
  })
  await page.route('**/api/v1/renders/*', async route => route.fulfill({ status: 503 }))
  await page.getByRole('button', { name: 'Sort', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText(/queue is full/)
  await page.getByRole('button', { name: 'Retry render' }).click()
  await expect(page.getByText('Generated video', { exact: true })).toBeVisible()
  expect(submissions).toBe(2)
})
