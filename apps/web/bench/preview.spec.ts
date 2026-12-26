import { text } from 'node:stream/consumers'
import { isDeepStrictEqual } from 'node:util'
import { expect, test, type Page } from '@playwright/test'
import { edition } from '../lib/identity'
import { validate } from '../lib/interchange'
import type { Reply, Request as ReviewRequest } from '../lib/review-data'
import type { Library } from '../lib/types'
import { syntheticLibrary } from '../tests/library-fixture'

function fixtures() {
  const current = syntheticLibrary(5000)
  const padding = ' Local gallery observations.'.repeat(80).slice(0, 2048)
  for (const note of current.notes) note.body += padding
  const replacement = structuredClone(current)
  const mira = replacement.notes.find((n) => n.id === 'mira')!
  mira.home = 'domain'
  mira.c = 'ml'
  mira.body += 'A new gallery classification'
  replacement.notes.find((n) => n.id === 'museum')!.body += 'Another gallery visit'
  replacement.collections.find((c) => c.id === 'math')!.name = 'Applied Mathematics'
  replacement.options.connected.labels = !replacement.options.connected.labels
  return { current, replacement }
}

const file = (data: Library) => ({
  name: 'synthetic.json',
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(data)),
})

type Sample = {
  firstFrame: number
  largestGap: number
  readyFrame: number
  total: number
}

// Start at the actual input change, excluding Playwright's file transfer.
// Work happens in the page clock domain, with no polling across processes.
function installTimer(input: Element) {
  const previewTiming = new Promise<Sample>((resolve, reject) => {
    function ready(dialog: Element) {
      const heading = document.activeElement
      if (!dialog.contains(heading) || heading?.textContent?.trim() !== 'Review replacement')
        return false
      const buttons = Array.from(dialog.querySelectorAll<HTMLButtonElement>('button:enabled'))
        .filter((button) => button.tabIndex >= 0)
        .map((button) => button.textContent?.trim())
      if (!buttons.includes('Cancel') || !buttons.includes('Confirm replacement')) return false
      const impact = new Map(
        Array.from(
          dialog.querySelectorAll('tbody tr'),
          (row) =>
            [
              row.querySelector('th')?.textContent?.trim(),
              Array.from(row.querySelectorAll('td'), (cell) => cell.textContent?.trim()).join(','),
            ] as const,
        ),
      )
      return (
        impact.get('Notes') === '0,2,0' &&
        impact.get('Connections') === '0,0,0' &&
        impact.get('Collections') === '0,1,0' &&
        dialog.querySelector('#replacement-settings')?.textContent?.includes('view preferences')
      )
    }
    input.addEventListener(
      'change',
      () => {
        const start = performance.now()
        let last = start,
          largestGap = 0
        let firstFrame: number | undefined
        let readyFrame: number | undefined
        function frame() {
          const now = performance.now()
          const elapsed = now - start
          if (elapsed > 20000)
            return reject(new Error('The file preview did not become interactive'))
          firstFrame ??= elapsed
          // Include change to first callback and the final interval. These
          // gaps include display scheduling and are not CPU task durations.
          largestGap = Math.max(largestGap, now - last)
          last = now
          const dialog = document.querySelector('dialog[open]')
          if (!dialog || dialog.querySelector('[role="alert"]')) {
            reject(new Error('File review closed or failed'))
            return
          }
          if (ready(dialog)) {
            // Two consecutive ready frames cross a paint opportunity.
            if (readyFrame !== undefined) {
              resolve({ firstFrame, largestGap, readyFrame, total: elapsed })
              return
            }
            readyFrame = elapsed
          } else readyFrame = undefined
          requestAnimationFrame(frame)
        }
        requestAnimationFrame(frame)
      },
      { capture: true, once: true },
    )
  })
  Object.assign(window, { previewTiming })
}

const action = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function checkGraph(page: Page) {
  const status = page.locator('[aria-label="Knowledge graph"] [role="status"]')
  await expect(status).toContainText('5000 nodes')
  await expect(status).toContainText('4999 connections')
}

// Leave the chooser open for the next action. Validate actual exports, including
// the excluded subject and its edge, without logging or keeping the files.
async function fullBackup(page: Page) {
  await action(page, 'Import & Export').click()
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    action(page, 'Full JSON backup').click(),
  ])
  try {
    return validate(JSON.parse(await text(await file.createReadStream())))
  } finally {
    await file.delete()
  }
}

// The initial import also uses a worker, warming its resources before timing.
async function populate(page: Page, current: Library, initial: ReturnType<typeof file>) {
  await page.goto('/')
  const chooser = page.getByLabel('Choose a file')
  await action(page, 'Import & Export').click()
  await chooser.setInputFiles(initial)
  await action(page, 'Confirm replacement').click()
  await checkGraph(page)
  const before = await fullBackup(page)
  expect(isDeepStrictEqual(before, { ...current, generation: before.generation })).toBe(true)
  return { chooser, before }
}

function report(mode: string, bytes: number, samples: Record<string, number>[]) {
  const medianMs = Object.fromEntries(
    Object.keys(samples[0]).map((key) => [
      key,
      samples.map((s) => s[key]).sort((a, b) => a - b)[1],
    ]),
  )
  console.log(
    JSON.stringify({ edition, mode, bytes, previewMs: samples, medianMs }, (_, value) =>
      typeof value === 'number' ? +value.toFixed(1) : value,
    ),
  )
}

test('keyboard-ready review in three populated libraries per path, with and without workers', async ({
  browser,
  baseURL,
  viewport,
}) => {
  const { current, replacement } = fixtures()
  const initial = file(current)
  const candidate = file(replacement)
  const runs = { worker: [] as Sample[], foreground: [] as Sample[] }
  // Interleave the two paths so changes in host load affect both.
  for (const mode of [
    'worker',
    'foreground',
    'foreground',
    'worker',
    'worker',
    'foreground',
  ] as const) {
    const context = await browser.newContext({ baseURL, viewport })
    try {
      const page = await context.newPage()
      let errors = 0
      page.on('pageerror', () => errors++)
      const { chooser, before } = await populate(page, current, initial)

      let launches = 0
      page.on('worker', (worker) => {
        if (worker.url().includes('backup-review.')) launches++
      })
      if (mode === 'foreground') {
        // Simulate a browser without dedicated workers only for this preview.
        await page.evaluate(() => {
          Object.defineProperty(window, 'Worker', { value: undefined, configurable: true })
        })
      }
      await chooser.evaluate(installTimer)
      await chooser.setInputFiles(candidate)
      const sample = await page.evaluate(() => {
        const timer = (window as Window & { previewTiming?: Promise<Sample> }).previewTiming
        if (!timer) throw new Error('Preview timer was not installed')
        return timer
      })

      await expect(page.getByRole('heading', { name: 'Review replacement' })).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(action(page, 'Cancel')).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(action(page, 'Confirm replacement')).toBeFocused()
      await page.keyboard.press('Shift+Tab')
      await expect(action(page, 'Cancel')).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(page.getByRole('dialog')).toBeHidden()
      await expect(action(page, 'Import & Export')).toBeFocused()
      await page.reload()
      await checkGraph(page)
      expect(isDeepStrictEqual(await fullBackup(page), before)).toBe(true)
      expect(errors).toBe(0)
      expect(launches).toBe(mode === 'worker' ? 1 : 0)
      runs[mode].push(sample)
    } finally {
      await context.close()
    }
  }

  for (const [mode, samples] of Object.entries(runs)) {
    report(mode, candidate.buffer.length, samples)
  }
})

// Observe one real review in a disposable document. Keep only timestamps and
// protocol counts. The original post receives exactly the caller's arguments.
function observeReviewWorker() {
  const counts = { workers: 0, reviews: 0, ready: 0, confirms: 0, candidates: 0 }
  const marks = {
    start: 0,
    constructed: 0,
    review: 0,
    posted: 0,
    ready: 0,
    confirm: 0,
    dispatch: 0,
    received: 0,
  }
  window.Worker = class extends Worker {
    constructor(url: string | URL, options?: WorkerOptions) {
      const start = performance.now()
      super(url, options)
      const constructed = performance.now()
      if (options?.name !== 'backup-review' && !String(url).includes('backup-review.')) return
      marks.start = start
      marks.constructed = constructed
      counts.workers++
      const post = this.postMessage
      this.postMessage = function (...args: unknown[]) {
        const { kind } = args[0] as ReviewRequest
        const before = performance.now()
        Reflect.apply(post, this, args)
        if (kind === 'review') {
          marks.posted = performance.now()
          marks.review = before
          counts.reviews++
        } else if (kind === 'confirm') {
          marks.confirm = before
          counts.confirms++
        }
      }
      this.addEventListener('message', (event: MessageEvent<Reply>) => {
        const dispatch = performance.now()
        // Browsers can defer decoding until the first access to event.data.
        const kind = event.data.kind
        const received = performance.now()
        if (kind === 'ready') {
          marks.ready = received
          counts.ready++
        } else if (kind === 'library') {
          marks.dispatch = dispatch
          marks.received = received
          counts.candidates++
        }
      })
    }
  }
  return { counts, marks, origin: performance.timeOrigin }
}

test('review worker startup and confirmation in three populated libraries', async ({
  browser,
  baseURL,
  viewport,
}) => {
  const { current, replacement } = fixtures()
  const initial = file(current)
  const candidate = file(replacement)
  const samples = []
  for (let i = 0; i < 3; i++) {
    const context = await browser.newContext({ baseURL, viewport })
    try {
      const page = await context.newPage()
      let errors = 0
      page.on('pageerror', () => errors++)
      const { chooser, before } = await populate(page, current, initial)

      const probe = await page.evaluateHandle(observeReviewWorker)
      const [worker] = await Promise.all([
        page.waitForEvent('worker', (worker) => worker.url().includes('backup-review.')),
        chooser.setInputFiles(candidate),
      ])
      await expect(page.getByRole('heading', { name: 'Review replacement' })).toBeFocused()
      const pending = { workers: 1, reviews: 1, ready: 1, confirms: 0, candidates: 0 }
      expect(await probe.evaluate((state) => state.counts)).toEqual(pending)
      // Read the worker's time origin only after it answered. Browser clock
      // rounding limits the estimate. Scripts can finish loading much later.
      const workerOrigin = await worker.evaluate(() => performance.timeOrigin)
      await action(page, 'Confirm replacement').click()
      await expect(page.getByRole('dialog')).toBeHidden()
      const { counts, marks, origin } = await probe.jsonValue()
      await probe.dispose()
      expect(counts).toEqual({ ...pending, confirms: 1, candidates: 1 })

      await checkGraph(page)
      const committed = await fullBackup(page)
      expect(
        isDeepStrictEqual(committed, { ...replacement, generation: before.generation + 1 }),
      ).toBe(true)
      await page.reload()
      await checkGraph(page)
      expect(isDeepStrictEqual(await fullBackup(page), committed)).toBe(true)
      expect(errors).toBe(0)

      // Cumulative ready and candidate intervals overlap their components.
      // Confirm starts at dispatch of the request, excluding review dwell time.
      samples.push({
        constructorCall: marks.constructed - marks.start,
        globalOriginFromStart: workerOrigin - origin - marks.start,
        reviewPost: marks.posted - marks.review,
        readyAfterPost: marks.ready - marks.posted,
        readyFromStart: marks.ready - marks.start,
        confirmToDispatch: marks.dispatch - marks.confirm,
        firstDataAccess: marks.received - marks.dispatch,
        confirmToCandidate: marks.received - marks.confirm,
      })
    } finally {
      await context.close()
    }
  }
  report('worker-exchange', candidate.buffer.length, samples)
})
