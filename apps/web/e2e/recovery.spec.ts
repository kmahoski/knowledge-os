import { text } from 'node:stream/consumers'
import { test, expect, type Page } from '@playwright/test'
import domain from '../../../fixtures/legacy-domain-v1.json'
import personal from '../../../fixtures/personal-only-v1.json'
import math from '../../../fixtures/math-only-view-v2.json'
import { validate } from '../lib/interchange'
import { interruptUpgrade } from './interrupt'

const action = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function choose(page: Page, contents: unknown) {
  await action(page, 'Import & Export').click()
  await page.getByLabel('Choose a file').setInputFiles({
    name: 'synthetic.json',
    mimeType: 'application/json',
    buffer: Buffer.from(typeof contents === 'string' ? contents : JSON.stringify(contents)),
  })
}

async function confirm(page: Page) {
  const button = action(page, 'Confirm replacement')
  await button.click()
  await expect(button).toBeHidden()
}

async function totals(page: Page, notes: number, edges: number) {
  const graph = page.getByRole('region', { name: 'Knowledge graph' })
  await expect(graph.getByText(notes + ' nodes', { exact: true })).toBeVisible()
  await expect(graph.getByText(edges + ' connections', { exact: true })).toBeVisible()
}

async function download(page: Page, label: 'Visible JSON' | 'Full JSON backup') {
  await action(page, 'Import & Export').click()
  const [file] = await Promise.all([page.waitForEvent('download'), action(page, label).click()])
  try {
    return JSON.parse(await text(await file.createReadStream()))
  } finally {
    await file.delete()
  }
}

test('invalid and canceled imports leave the previous graph intact, and replacement has an undo checkpoint', async ({
  page,
}) => {
  await page.goto('/')
  await choose(page, math)
  await confirm(page)
  await totals(page, 45, 97)

  await choose(page, '{"version":')
  await expect(page.getByRole('alert').filter({ hasText: /choose another file/i })).toBeVisible()
  await page.reload()
  await totals(page, 45, 97)

  await choose(page, personal)
  await expect(action(page, 'Confirm replacement')).toBeVisible()
  await action(page, 'Cancel').click()
  await page.reload()
  await totals(page, 45, 97)

  await choose(page, domain)
  await confirm(page)
  await totals(page, 42, 99)
  await page.reload()
  await action(page, 'Import & Export').click()
  await action(page, 'Undo last import').click()
  await confirm(page)
  await totals(page, 45, 97)
  await page.reload()
  await totals(page, 45, 97)
})

test('visible JSON stays scoped while a full download restores excluded subjects in a clean profile', async ({
  page,
  browser,
  baseURL,
}) => {
  await page.goto('/')
  await choose(page, math)
  await confirm(page)
  await totals(page, 45, 97)

  const subset = await download(page, 'Visible JSON')
  expect(subset.kind).toBe('visible-subset')
  expect(subset.notes).toHaveLength(45)
  expect(subset.edges).toHaveLength(97)
  expect(subset.notes).not.toContainEqual(expect.objectContaining({ id: 'ml' }))
  expect(subset).not.toHaveProperty('recent')

  await page.reload()
  const original = validate(await download(page, 'Full JSON backup'))
  expect(original.included).toEqual(['math'])
  expect(original.notes).toHaveLength(79)
  expect(original.edges).toHaveLength(187)
  const clean = await browser.newContext({ baseURL })
  try {
    const restored = await clean.newPage()
    await restored.goto('/')
    await choose(restored, original)
    await confirm(restored)
    await totals(restored, 45, 97)
    await restored.reload()
    await totals(restored, 45, 97)
    const result = validate(await download(restored, 'Full JSON backup'))
    // Transaction generations are local to the destination library.
    expect({ ...result, generation: original.generation }).toEqual(original)
  } finally {
    await clean.close()
  }
})

test('same-origin v2 takes precedence over v1, keeps both sources and prompts only before migration', async ({
  page,
}) => {
  const source = {
    'knowledge-os.workspace.v1': JSON.stringify(domain),
    'knowledge-os.spaces.v2': JSON.stringify(math),
  }
  // Open only a static asset so that both keys predate the first application load.
  await page.goto('/mark.svg')
  await page.evaluate((values) => {
    for (const [key, value] of Object.entries(values)) localStorage.setItem(key, value)
  }, source)
  await page.goto('/')
  await confirm(page)
  await totals(page, 45, 97)
  await page.reload()
  await totals(page, 45, 97)
  await expect(action(page, 'Confirm replacement')).toBeHidden()
  for (const [name, n, e] of [
    ['Domain Knowledge', 42, 99],
    ['Personal', 37, 83],
    ['Connected', 45, 97],
  ] as const) {
    await page.getByRole('button', { name: /switch workspace/i }).click()
    await action(page, name).click()
    await totals(page, n, e)
  }
  const after = await page.evaluate(
    (keys) => Object.fromEntries(keys.map((key) => [key, localStorage.getItem(key)])),
    Object.keys(source),
  )
  expect(after).toEqual(source)
})

test('a quota failure at the final write rolls back the replacement and its checkpoint', async ({
  page,
}) => {
  await page.goto('/')
  await choose(page, math)
  await confirm(page)
  await totals(page, 45, 97)
  await choose(page, domain)
  // Fail the final write after the recovery records have already been queued.
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (value: unknown, key?: IDBValidKey) {
      if (key === 'live') throw new DOMException('Test interruption', 'QuotaExceededError')
      return original.call(this, value, key)
    }
  })
  await action(page, 'Confirm replacement').click()
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('storage')
  await page.reload()
  await totals(page, 45, 97)
  await action(page, 'Import & Export').click()
  await action(page, 'Undo last import').click()
  await confirm(page)
  await expect(page.getByText('0 notes · 0 connections')).toBeVisible()
})

test('a stale undo and a final-write abort preserve the newer library and its checkpoint', async ({
  page,
  context,
}) => {
  await page.goto('/')
  await choose(page, math)
  await confirm(page)
  await totals(page, 45, 97)
  const original = validate(await download(page, 'Full JSON backup'))
  await page.keyboard.press('Escape')
  const preview = async (tab: Page) => {
    await action(tab, 'Import & Export').click()
    await action(tab, 'Undo last import').click()
    await expect(action(tab, 'Confirm replacement')).toBeVisible()
  }
  const stale = await context.newPage()
  await stale.goto('/')
  await preview(stale)
  await choose(page, domain)
  await confirm(page)
  await totals(page, 42, 99)
  const newer = validate(await download(page, 'Full JSON backup'))
  await page.keyboard.press('Escape')
  await action(stale, 'Confirm replacement').click()
  await expect(stale.getByRole('dialog').getByRole('alert')).toContainText('another tab')
  await stale.close()

  await preview(page)
  // Abort the real transaction after the writes have been queued, including
  // the replacement of the undo checkpoint itself.
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (value: unknown, key?: IDBValidKey) {
      const request = put.call(this, value, key)
      if (this.name === 'records' && key === 'live') this.transaction.abort()
      return request
    }
  })
  await action(page, 'Confirm replacement').click()
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText(/storage|interrupted/i)
  await page.reload()
  expect(validate(await download(page, 'Full JSON backup'))).toEqual(newer)
  await action(page, 'Undo last import').click()
  await confirm(page)
  await page.reload()
  expect(validate(await download(page, 'Full JSON backup'))).toEqual({
    ...original,
    generation: newer.generation + 1,
  })
})

test('an aborted schema upgrade leaves the complete library and import checkpoint readable', async ({
  page,
}) => {
  await page.goto('/')
  await choose(page, math)
  await confirm(page)
  await totals(page, 45, 97)
  const original = validate(await download(page, 'Full JSON backup'))
  await interruptUpgrade(page)
  await page.reload()
  await totals(page, 45, 97)
  expect(validate(await download(page, 'Full JSON backup'))).toEqual(original)
  await action(page, 'Undo last import').click()
  await confirm(page)
  await expect(page.getByText('0 notes · 0 connections')).toBeVisible()
})

test('storage denial offers recovery and retry without presenting a new library', async ({
  page,
}) => {
  await page.addInitScript(() => {
    IDBFactory.prototype.open = () => {
      throw new DOMException('Synthetic storage denial', 'SecurityError')
    }
  })
  await page.goto('/')
  await expect(action(page, 'Retry')).toBeVisible()
  await expect(action(page, 'Recover previous copy')).toBeVisible()
  await expect(action(page, 'New Note')).toHaveCount(0)
  await expect(action(page, 'Load fictional examples')).toHaveCount(0)
})

test('recover a missing live record after repeated edits and preserve the excluded subject', async ({
  page,
}) => {
  const { syntheticLibrary } = await import('../tests/library-fixture')
  const { storageName, testPort } = await import('../lib/identity')
  const sample = syntheticLibrary(150)
  await page.goto('/')
  await choose(page, sample)
  await confirm(page)
  await totals(page, 150, 149)
  await action(page, 'Search').click()
  const query = page.getByLabel('Search notes')
  await query.fill('Museum Visit 2018')
  await query.press('Enter')
  const inspector = page.getByRole('complementary', { name: 'Note inspector' })
  for (const body of ['First gallery edit', 'Second gallery edit']) {
    await inspector.getByRole('button', { name: 'Edit', exact: true }).click()
    await page.getByLabel('Note body').fill(body)
    await action(page, 'Save note').click()
    await expect(inspector).toContainText(body)
  }
  // Damage only the synthetic Playwright database on the test origin.
  expect(new URL(page.url()).origin).toBe('http://127.0.0.1:' + testPort)
  const head = await page.evaluate(
    (name) =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open(name)
        req.onerror = () => reject(req.error)
        req.onsuccess = () => {
          const db = req.result
          const tx = db.transaction('records', 'readwrite')
          const store = tx.objectStore('records')
          const previous = store.get('live')
          store.delete('live')
          tx.oncomplete = () => {
            db.close()
            resolve([previous.result.format, previous.result.notes?.length])
          }
          tx.onabort = () => reject(tx.error)
        }
      }),
    storageName,
  )
  expect(head).toEqual(['note-edits-v1', 1])
  await page.reload()
  await expect(action(page, 'Recover previous copy')).toBeVisible()
  await expect(action(page, 'New Note')).toHaveCount(0)
  page.once('dialog', (dialog) => dialog.accept())
  await action(page, 'Recover previous copy').click()
  await totals(page, 150, 149)
  const restored = validate(await download(page, 'Full JSON backup'))
  expect(restored.notes.find((n) => n.id === 'museum')?.body).toBe('First gallery edit')
  expect(restored.notes.find((n) => n.id === 'hidden-math')).toEqual(sample.notes.at(-1))
  expect(restored.edges).toEqual(sample.edges)
})
