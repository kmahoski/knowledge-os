import { expect, test, type Page } from '@playwright/test'
import { storageName, testPort } from '../lib/identity'
import { syntheticLibrary } from '../tests/library-fixture'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const opener = (page: Page) => button(page, 'Import & Export')
const cells = (page: Page) =>
  page.getByRole('table', { name: 'Effect on current library' }).getByRole('cell')

async function choose(page: Page, contents: string) {
  await opener(page).click()
  await upload(page, contents)
}

async function upload(page: Page, contents: string) {
  await page.getByLabel('Choose a file').setInputFiles({
    name: 'synthetic.json',
    mimeType: 'application/json',
    buffer: Buffer.from(contents),
  })
}

function watchLogs(page: Page, marker: string) {
  let leaked = false
  page.on('console', (message) => {
    leaked ||= message.text().includes(marker)
  })
  page.on('pageerror', (error) => {
    leaked ||= error.message.includes(marker)
  })
  return () => leaked
}

async function confirm(page: Page) {
  await button(page, 'Confirm replacement').click()
  await expect(page.getByRole('dialog')).toBeHidden()
}

async function graph(page: Page, count: number, title: string) {
  const view = page.getByRole('region', { name: 'Knowledge graph' })
  await expect(view.getByText(count + ' nodes', { exact: true })).toBeVisible()
  await expect(view.getByText(count - 1 + ' connections', { exact: true })).toBeVisible()
  await expect(button(page, 'Open ' + title)).toBeVisible()
}

test('Escape terminates a pending large review and returns focus before the next import', async ({
  page,
}) => {
  await page.goto('/')
  await expect(opener(page)).toBeVisible()
  // Hold the first dispatch on a real worker without examining the import payload.
  const gate = await page.evaluateHandle(() => {
    const post = Worker.prototype.postMessage
    let resume: (() => void) | undefined
    const state = { waiting: false, terminated: false, release: () => resume?.() }
    Worker.prototype.postMessage = function (...args: unknown[]) {
      Worker.prototype.postMessage = post
      const stop = this.terminate.bind(this)
      this.terminate = () => {
        stop()
        state.terminated = true
      }
      resume = () => Reflect.apply(post, this, args)
      state.waiting = true
    }
    return state
  })
  await choose(page, JSON.stringify(syntheticLibrary(5000)))
  await expect.poll(() => gate.evaluate((state) => state.waiting)).toBe(true)
  await expect(page.getByRole('dialog').getByRole('status')).toContainText(/checking/i)
  await expect(button(page, 'Cancel review')).toBeVisible()
  await expect(button(page, 'Undo last import')).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(opener(page)).toBeFocused()
  await expect.poll(() => gate.evaluate((state) => state.terminated)).toBe(true)

  const next = syntheticLibrary(8)
  next.notes[1].title = 'Next gallery visit'
  await choose(page, JSON.stringify(next))
  await gate.evaluate((state) => state.release())
  await gate.dispose()
  await expect(cells(page)).toHaveText(['9', '0', '0', '8', '0', '0', '0', '0', '0'])
  await confirm(page)
  await graph(page, 8, 'Next gallery visit')
})

async function seedWithCheckpoint(page: Page) {
  await page.goto('/')
  for (const [count, title] of [
    [6, 'Prior gallery visit'],
    [12, 'Current gallery visit'],
  ] as const) {
    const sample = syntheticLibrary(count)
    sample.notes[1].title = title
    await choose(page, JSON.stringify(sample))
    await confirm(page)
  }
}

test('a large offline review and invalid JSON preserve the library and undo checkpoint', async ({
  page,
  context,
}) => {
  await seedWithCheckpoint(page)
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
  await context.setOffline(true)
  await page.reload()
  await graph(page, 12, 'Current gallery visit')

  // A successful review must come from a worker even on the first offline use.
  const worker = await page.evaluateHandle(() => {
    const state = { replied: false }
    const post = Worker.prototype.postMessage
    Worker.prototype.postMessage = function (...args: unknown[]) {
      Worker.prototype.postMessage = post
      this.addEventListener(
        'message',
        () => {
          state.replied = true
        },
        { once: true },
      )
      Reflect.apply(post, this, args)
    }
    return state
  })
  const large = JSON.stringify(syntheticLibrary(5000))
  await choose(page, large)
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('5001 notes and 5000 links')
  await expect(dialog).not.toContainText('Museum Visit Geometry')
  await expect(cells(page)).toHaveText(['4988', '1', '0', '4988', '0', '0', '0', '0', '0'])
  expect(await worker.evaluate((state) => state.replied)).toBe(true)
  await worker.dispose()
  await button(page, 'Cancel').click()

  // A native JSON parser may quote the invalid token. The app must not expose it.
  const marker = 'HUSH731'
  const leaked = watchLogs(page, marker)
  await choose(page, marker + large)
  await expect(dialog.getByRole('alert')).toContainText(/choose another file/i)
  await expect(dialog).not.toContainText(marker)
  await expect(button(page, 'Confirm replacement')).toHaveCount(0)
  await expect(page.getByLabel('Choose a file')).toBeEnabled()
  await page.reload()
  await graph(page, 12, 'Current gallery visit')
  expect(leaked()).toBe(false)

  await opener(page).click()
  await button(page, 'Undo last import').click()
  await expect(cells(page)).toHaveText(['0', '1', '6', '0', '0', '6', '0', '0', '0'])
  await confirm(page)
  await graph(page, 6, 'Prior gallery visit')
})

test('a worker releases the candidate only on confirmation and a failed write can retry', async ({
  page,
}) => {
  await page.goto('/')
  await expect(opener(page)).toBeVisible()
  const audit = await page.evaluateHandle(() => {
    const messages: string[][] = []
    const post = Worker.prototype.postMessage
    Worker.prototype.postMessage = function (...args: unknown[]) {
      Worker.prototype.postMessage = post
      this.addEventListener('message', ({ data }) => {
        messages.push([data.kind, ...Object.keys(data).sort()])
      })
      Reflect.apply(post, this, args)
    }
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (value: unknown, key?: IDBValidKey) {
      if (this.name === 'records' && key === 'live') {
        IDBObjectStore.prototype.put = put
        throw new DOMException('Test interruption', 'QuotaExceededError')
      }
      return put.call(this, value, key)
    }
    return messages
  })
  const backup = syntheticLibrary(8)
  backup.notes[1].body += 'x'.repeat(512 * 1024)
  await choose(page, JSON.stringify(backup))
  await expect(cells(page)).toHaveText(['9', '0', '0', '8', '0', '0', '0', '0', '0'])
  const ready = ['ready', 'description', 'impact', 'kind']
  expect(await audit.jsonValue()).toEqual([ready])
  await button(page, 'Confirm replacement').click()
  const error = page.getByRole('dialog').getByRole('alert')
  await expect(error).toContainText('storage')
  await expect(error).toBeFocused()
  const confirmed = [ready, ['library', 'kind', 'library']]
  expect(await audit.jsonValue()).toEqual(confirmed)
  await confirm(page)
  expect(await audit.jsonValue()).toEqual(confirmed)
  await audit.dispose()
  await page.reload()
  await graph(page, 8, 'Museum Visit')
})

// Read both records together on the disposable test origin without leaving the dialog.
async function savedCopies(page: Page) {
  expect(new URL(page.url()).origin).toBe('http://127.0.0.1:' + testPort)
  return page.evaluate(
    (name) =>
      new Promise<unknown[]>((resolve, reject) => {
        const request = indexedDB.open(name)
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
          const db = request.result
          const tx = db.transaction('records', 'readonly')
          const store = tx.objectStore('records')
          const current = store.get('live')
          const checkpoint = store.get('before-import')
          tx.oncomplete = () => resolve([current.result, checkpoint.result])
          tx.onabort = () => reject(tx.error)
          db.close()
        }
      }),
    storageName,
  )
}

test('failed workers return to file choice and a late candidate cannot replace a new selection', async ({
  page,
}) => {
  await seedWithCheckpoint(page)
  const before = await savedCopies(page)
  expect(before.every(Boolean)).toBe(true)
  const marker = 'PRIVATE-SYNTHETIC-READ-731'
  const leaked = watchLogs(page, marker)
  const probe = await page.evaluateHandle((message) => {
    const post = Worker.prototype.postMessage
    const stopped = new Set<Worker>()
    let failIdle: (() => void) | undefined
    let replay: (() => void) | undefined
    let replayed = false
    let started = 0
    window.Worker = class extends Worker {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options)
        const run = ++started
        const stop = this.terminate.bind(this)
        this.terminate = () => {
          stopped.add(this)
          stop()
        }
        const fail = () =>
          this.dispatchEvent(new ErrorEvent('error', { message, cancelable: true }))
        if (run === 1) queueMicrotask(fail)
        if (run === 2) failIdle = fail
        if (run === 3) {
          // Register before the app. Worker events can reach a previously
          // installed onmessage handler before a later capture listener.
          this.addEventListener('message', (event) => {
            if (replay || event.data.kind !== 'library') return
            event.stopImmediatePropagation()
            replay = () => this.dispatchEvent(new MessageEvent('message', { data: event.data }))
            this.dispatchEvent(new MessageEvent('messageerror', { data: message }))
          })
        }
      }
    }
    return {
      terminated: () => stopped.size,
      failIdle: () => failIdle?.(),
      replayed: () => replayed,
      raceNextConfirmation() {
        const stale = replay
        if (!stale) throw new Error('No rejected candidate to replay')
        Worker.prototype.postMessage = function (...args: unknown[]) {
          Worker.prototype.postMessage = post
          stale()
          replayed = true
          Reflect.apply(post, this, args)
        }
      },
    }
  }, marker)

  const dialog = page.getByRole('dialog')
  const alert = dialog.getByRole('alert')
  const backup = syntheticLibrary(8)
  backup.notes[1].title = 'Rejected gallery visit'
  backup.notes[1].body += 'x'.repeat(512 * 1024)
  await opener(page).click()
  for (const step of [1, 2, 3]) {
    await upload(page, JSON.stringify(backup))
    if (step === 2) {
      await expect(button(page, 'Confirm replacement')).toBeEnabled()
      await probe.evaluate((state) => state.failIdle())
    }
    if (step === 3) await button(page, 'Confirm replacement').click()
    await expect(alert, 'Recover from worker failure ' + step).toBeFocused()
    await expect(alert).toContainText(/choose another file/i)
    await expect(dialog).not.toContainText(marker)
    await expect(button(page, 'Confirm replacement')).toHaveCount(0)
    await expect(page.getByLabel('Choose a file')).toBeEnabled()
    expect(await probe.evaluate((state) => state.terminated())).toBe(step)
    expect(await savedCopies(page)).toEqual(before)
  }

  // Same counts and IDs, different text. Only the freshly approved file may win.
  backup.notes[1].title = 'Approved gallery visit'
  await upload(page, JSON.stringify(backup))
  await expect(button(page, 'Confirm replacement')).toBeEnabled()
  await expect(alert).toHaveCount(0)
  await probe.evaluate((state) => state.raceNextConfirmation())
  await confirm(page)
  expect(await probe.evaluate((state) => state.replayed())).toBe(true)
  await probe.dispose()
  await page.reload()
  await graph(page, 8, 'Approved gallery visit')
  await expect(button(page, 'Open Rejected gallery visit')).toHaveCount(0)
  expect(leaked()).toBe(false)
})
