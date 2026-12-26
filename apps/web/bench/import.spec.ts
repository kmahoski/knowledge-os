import { text } from 'node:stream/consumers'
import { isDeepStrictEqual } from 'node:util'
import { expect, test, type Browser, type BrowserContextOptions, type Page } from '@playwright/test'
import { edition, storageName } from '../lib/identity'
import { validate } from '../lib/interchange'
import type { Edits } from '../lib/note-edits'
import type { Library } from '../lib/types'
import { syntheticLibrary } from '../tests/library-fixture'

const count = 5000
type Sample = {
  clones: number
  reads: number
  writes: number
  ms: Record<string, number>
}

// Install after file preview, in the disposable page only. The click capture
// listener starts the clock before React runs the confirmation handler.
function instrument(button: Element, name: string) {
  if ('importTiming' in window) throw new Error('Reload before timing another confirmation')
  // A replacement and its undo have identical graph counts and canvas size.
  // The first keyboard target moves collections, changing its rendered title.
  const graphSelector = '[aria-label="Knowledge graph"]'
  const marker = (graph: Element | null) =>
    graph?.querySelector('[data-note="mira"]')?.getAttribute('title')
  const prior = marker(document.querySelector(graphSelector))
  const result = new Promise<Sample>((resolve, reject) => {
    let start = 0,
      readStart = 0,
      readEnd = 0,
      firstWrite = 0,
      lastWrite = 0
    let clones = 0,
      cloneTime = 0,
      reads = 0,
      writes = 0,
      writeTime = 0
    let tx: IDBTransaction | undefined
    document.addEventListener(
      'click',
      (event) => {
        if (button.contains(event.target as Node)) start = performance.now()
      },
      { capture: true, once: true },
    )

    // Only count the full candidate clone before the transaction. The absence
    // of this call is valid for implementations that avoid a redundant copy.
    const clone = window.structuredClone.bind(window)
    window.structuredClone = function <T>(value: T, options?: StructuredSerializeOptions) {
      if (
        !start ||
        tx ||
        !value ||
        typeof value !== 'object' ||
        !('notes' in value && 'edges' in value)
      )
        return clone(value, options)
      const before = performance.now()
      const copy = clone(value, options)
      cloneTime += performance.now() - before
      clones++
      return copy
    }

    function completed() {
      const complete = performance.now()
      if (!reads || !writes || readEnd > firstWrite) {
        reject(new Error('Expected head reads to finish before the import writes'))
        return
      }
      function frame() {
        if (performance.now() - complete > 20000) {
          reject(new Error('Timed out waiting for the replacement graph'))
          return
        }
        const graph = document.querySelector(graphSelector)
        const canvas = graph?.querySelector('canvas')
        const title = marker(graph)
        const scale = Math.min(2, window.devicePixelRatio)
        if (
          button.isConnected ||
          !title ||
          title === prior ||
          !canvas ||
          !canvas.width ||
          !canvas.height ||
          canvas.width !== Math.round(canvas.clientWidth * scale) ||
          canvas.height !== Math.round(canvas.clientHeight * scale)
        ) {
          requestAnimationFrame(frame)
          return
        }
        // The next callback crosses a paint opportunity. It cannot measure
        // physical presentation or isolate time spent by the GPU.
        const ready = performance.now()
        requestAnimationFrame(() => {
          const end = performance.now()
          resolve({
            clones,
            reads,
            writes,
            ms: {
              setup: readStart - start - cloneTime,
              candidateClone: cloneTime,
              headRead: readEnd - readStart,
              prepare: firstWrite - readEnd,
              writeCalls: writeTime,
              betweenWrites: lastWrite - firstWrite - writeTime,
              completionWait: complete - lastWrite,
              toGraphFrame: ready - complete,
              nextFrame: end - ready,
              total: end - start,
            },
          })
        })
      }
      requestAnimationFrame(frame)
    }

    // Preserve native arguments and returned requests. The initial empty-head
    // read can issue a follow-up count. Observe the final success event before
    // the app reads the result, without forcing deserialization in the probe.
    const store = IDBObjectStore.prototype
    for (const method of ['get', 'count', 'delete', 'put'] as const) {
      const original = store[method]
      Object.defineProperty(store, method, {
        value(this: IDBObjectStore, ...args: unknown[]) {
          if (
            start &&
            !tx &&
            method === 'get' &&
            args[0] === 'live' &&
            this.name === 'records' &&
            this.transaction.mode === 'readwrite' &&
            this.transaction.db.name === name
          ) {
            tx = this.transaction
            tx.addEventListener('complete', completed, { capture: true, once: true })
            tx.addEventListener('abort', () => reject(new Error('Import transaction aborted')), {
              once: true,
            })
          }
          if (this.transaction !== tx) return Reflect.apply(original, this, args)
          const before = performance.now()
          const request: IDBRequest = Reflect.apply(original, this, args)
          if (method === 'get' || method === 'count') {
            if (!reads) readStart = before
            reads++
            request.addEventListener(
              'success',
              () => {
                readEnd = performance.now()
              },
              { once: true },
            )
          } else {
            lastWrite = performance.now()
            if (!writes) firstWrite = before
            writes++
            writeTime += lastWrite - before
          }
          return request
        },
      })
    }
  })
  Object.assign(window, { importTiming: result })
}

// Outside the stopwatch, check both the canonical store and the scoped UI.
// Only counts and booleans cross the browser boundary from the IndexedDB read.
async function stored(page: Page) {
  return page.evaluate(
    (name) =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open(name)
        open.onerror = () => reject(new Error('Could not reopen the library'))
        open.onsuccess = () => {
          const db = open.result
          const head = db.transaction('records').objectStore('records').get('live')
          db.close()
          head.onerror = () => reject(new Error('Could not read the library'))
          head.onsuccess = () => {
            if (head.result?.format === 'note-edits-v1') {
              const edits: Edits = head.result
              return resolve({
                pending: edits.notes.length,
                saves: edits.generation - edits.base,
                targets: ['museum', 'mira'].every((id) => edits.notes.some((n) => n.id === id)),
              })
            }
            const library: Library | undefined = head.result?.library
            if (!library) return reject(new Error('Missing imported library'))
            resolve({
              notes: library.notes.length,
              edges: library.edges.length,
              selection: library.view === 'connected' && library.included.join() === 'ml',
              hidden: library.notes.some((n) => n.id === 'hidden-math' && n.c === 'math'),
              preserved: library.edges.some((e) => e.from === 'museum' && e.to === 'hidden-math'),
            })
          }
        }
      }),
    storageName,
  )
}

async function verify(page: Page) {
  const status = page.locator('[aria-label="Knowledge graph"] [role="status"]')
  await expect(status).toContainText('5000 nodes')
  await expect(status).toContainText('4999 connections')
  expect(await stored(page)).toEqual({
    notes: count + 1,
    edges: count,
    selection: true,
    hidden: true,
    preserved: true,
  })
  await page.keyboard.press('Control+k')
  const query = page.getByLabel('Search notes')
  await query.fill('Museum Visit 2018')
  await expect(page.locator('dialog .note-row')).toHaveCount(1)
  await query.fill('#excluded-math')
  await expect(page.locator('dialog .note-row')).toHaveCount(0)
  await query.press('Escape')
}

const action = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function choose(page: Page, buffer: Buffer) {
  await action(page, 'Import & Export').click()
  await page.getByLabel('Choose a file').setInputFiles({
    name: 'synthetic.json',
    mimeType: 'application/json',
    buffer,
  })
}

// Both the file preview and loading the undo checkpoint precede confirmation.
async function timeConfirmation(page: Page) {
  const confirm = action(page, 'Confirm replacement')
  await confirm.evaluate(instrument, storageName)
  await confirm.click()
  return page.evaluate(() => {
    const timer = (window as Window & { importTiming?: Promise<Sample> }).importTiming
    if (!timer) throw new Error('Import timer was not installed')
    return timer
  })
}

async function threeProfiles(
  browser: Browser,
  options: BrowserContextOptions,
  run: (page: Page) => Promise<void>,
) {
  // Each context starts with empty storage. The browser process and server
  // can warm up, so report the first sample too and include it in the median.
  for (let i = 0; i < 3; i++) {
    const context = await browser.newContext(options)
    try {
      const page = await context.newPage()
      const errors: string[] = []
      page.on('pageerror', (e) => errors.push(e.name))
      await page.goto('/')
      await run(page)
      expect(errors).toEqual([])
    } finally {
      await context.close()
    }
  }
}

function report(name: string, samples: Sample[]) {
  const medianMs = Object.fromEntries(
    Object.keys(samples[0].ms).map((key) => [
      key,
      samples.map((sample) => sample.ms[key]).sort((a, b) => a - b)[1],
    ]),
  )
  console.log(
    JSON.stringify({ edition, visible: count, [name]: samples, medianMs }, (_, value) =>
      typeof value === 'number' ? +value.toFixed(1) : value,
    ),
  )
}

test('confirmation to first graph frame in three fresh libraries', async ({
  browser,
  baseURL,
  viewport,
}) => {
  const file = Buffer.from(JSON.stringify(syntheticLibrary(count)))
  const samples: Sample[] = []
  await threeProfiles(browser, { baseURL, viewport }, async (page) => {
    await choose(page, file)
    samples.push(await timeConfirmation(page))
    await verify(page)
    await page.reload()
    await verify(page)
  })
  report('freshContexts', samples)
})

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
    await page.keyboard.press('Escape')
  }
}

async function editPair(page: Page) {
  await page.keyboard.press('Control+k')
  const field = page.getByLabel('Search notes')
  await field.fill('Museum Visit 2018')
  await field.press('Enter')
  const inspector = page.getByRole('complementary', { name: 'Note inspector' })
  async function save(body: string) {
    await inspector.getByRole('button', { name: 'Edit', exact: true }).click()
    await page.getByLabel('Note body').fill(body)
    await action(page, 'Save note').click()
    await expect(page.getByRole('dialog')).toBeHidden()
    expect(
      await inspector.evaluate((el, value) => el.querySelector('p')?.textContent === value, body),
    ).toBe(true)
  }

  const museum = 'Second gallery edit'
  const mira = 'Updated gallery friend'
  await save('First gallery edit')
  await save(museum)
  await inspector.getByRole('button', { name: 'Mira', exact: true }).click()
  await save(mira)
  // The visit is stored separately from the last edited note. Undo must
  // restore it along with the two pending edits.
  await inspector.getByRole('button', { name: 'Museum Visit', exact: true }).click()
  await page.reload()
  expect(await stored(page)).toEqual({ pending: 2, saves: 3, targets: true })
  const before = await fullBackup(page)
  expect(before.recent.connected[0]).toBe('museum')
  expect(
    before.notes.some((n) => n.id === 'museum' && n.home === 'personal' && n.body === museum),
  ).toBe(true)
  expect(
    before.notes.some((n) => n.id === 'mira' && n.home === 'personal' && n.body === mira),
  ).toBe(true)
  return before
}

function replacementLibrary() {
  const library = syntheticLibrary(count)
  const mira = library.notes.find((n) => n.id === 'mira')!
  mira.home = 'domain'
  mira.c = 'ml'
  mira.body = 'A gallery classification example'
  library.notes.find((n) => n.id === 'museum')!.body = 'A different gallery visit'
  return validate(library)
}

async function verifyReload(page: Page, expected: Library) {
  await verify(page)
  // Reload also drops the previous timing hooks before measuring another write.
  await page.reload()
  await verify(page)
  const actual = await fullBackup(page)
  // A mismatch must not print the contents of either library.
  expect(isDeepStrictEqual({ ...actual, generation: expected.generation }, expected)).toBe(true)
  return actual
}

test('replacement and undo confirmation with pending edits in three populated libraries', async ({
  browser,
  baseURL,
  viewport,
}) => {
  const initial = Buffer.from(JSON.stringify(syntheticLibrary(count)))
  const replacement = replacementLibrary()
  const file = Buffer.from(JSON.stringify(replacement))
  const replacements: Sample[] = []
  const undos: Sample[] = []
  await threeProfiles(browser, { baseURL, viewport }, async (page) => {
    await choose(page, initial)
    await action(page, 'Confirm replacement').click()
    await verify(page)
    const before = await editPair(page)

    await choose(page, file)
    replacements.push(await timeConfirmation(page))
    const after = await verifyReload(page, replacement)
    expect(after.generation).toBe(before.generation + 1)

    await action(page, 'Import & Export').click()
    await action(page, 'Undo last import').click()
    undos.push(await timeConfirmation(page))
    const restored = await verifyReload(page, before)
    expect(restored.generation).toBe(after.generation + 1)
  })
  report('populatedReplacements', replacements)
  report('populatedUndos', undos)
})
