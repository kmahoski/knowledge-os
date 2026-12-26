import { expect, test, type Page } from '@playwright/test'
import { syntheticLibrary } from '../tests/library-fixture'
import { edition } from '../lib/identity'

const count = 5000
const median = (samples: number[]) =>
  Number(samples.sort((a, b) => a - b)[Math.floor(samples.length / 2)].toFixed(1))

// Start the browser clock at event dispatch, not while Playwright looks up a
// control. Finish after the requested DOM change has crossed a paint boundary.
async function measure(
  page: Page,
  event: 'click' | 'input' | 'keydown',
  selector: string,
  action: () => Promise<unknown>,
  text = '',
) {
  await page.evaluate(
    ({ event, selector, text }) => {
      const w = window as Window & { elapsed?: Promise<number> }
      w.elapsed = new Promise<number>((resolve, reject) => {
        document.addEventListener(
          event,
          () => {
            const start = performance.now()
            function painted() {
              if (performance.now() - start > 15000) {
                reject(new Error('Timed out waiting for ' + selector + ' after ' + event))
                return
              }
              const el = document.querySelector(selector)
              if (el && (!text || el.textContent?.includes(text))) {
                requestAnimationFrame(() => resolve(performance.now() - start))
              } else requestAnimationFrame(painted)
            }
            requestAnimationFrame(painted)
          },
          { capture: true, once: true },
        )
      })
    },
    { event, selector, text },
  )
  await action()
  return page.evaluate(() => {
    const timer = (window as Window & { elapsed?: Promise<number> }).elapsed
    if (!timer) throw new Error('Interaction timer not installed')
    return timer
  })
}

test('synthetic large-library interactions', async ({ page }) => {
  const db = syntheticLibrary(count)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.name))
  await page.goto('/')
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await click('Import & Export')
  await page.getByLabel('Choose a file').setInputFiles({
    name: 'benchmark.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(db)),
  })
  const graph = '[aria-label="Knowledge graph"] [role="status"]'
  const initial = await measure(
    page,
    'click',
    graph,
    () => click('Confirm replacement'),
    count + ' nodes',
  )
  await expect(page.locator(graph)).toContainText('4999 connections')
  const graphButtons = await page.locator('[data-note]').count()
  const samples = {
    palette: [] as number[],
    narrow: [] as number[],
    select: [] as number[],
    save: [] as number[],
    zoom: [] as number[],
  }
  let rows = 0
  for (let i = 0; i < 4; i++) {
    const zoom = await measure(
      page,
      'click',
      '[aria-label="Reset zoom"]',
      () => page.locator('[aria-label="Zoom in"]').click(),
      '120%',
    )
    await page.locator('[aria-label="Reset zoom"]').click()
    await expect(page.locator('[aria-label="Reset zoom"]')).toHaveText('100%')
    const palette = await measure(
      page,
      'keydown',
      'dialog [role="status"]',
      () => page.keyboard.press('Control+k'),
      '5000 results',
    )
    rows = await page.locator('dialog .note-row').count()
    const field = page.locator('dialog [aria-label="Search notes"]')
    const narrow = await measure(
      page,
      'input',
      'dialog .note-row',
      () => field.fill('Museum Visit 2018'),
      'Museum Visit',
    )
    await expect(page.locator('dialog .note-row')).toHaveCount(1)
    const select = await measure(
      page,
      'keydown',
      '[aria-label="Note inspector"] h2',
      () => field.press('Enter'),
      'Museum Visit',
    )
    const panel = page.locator('[aria-label="Note inspector"]')
    await expect(panel).not.toContainText('Geometry')
    await panel.getByRole('button', { name: 'Edit', exact: true }).click()
    const body = 'Synthetic gallery edit ' + i
    await page.locator('dialog [aria-label="Note body"]').fill(body)
    const save = await measure(
      page,
      'click',
      '[aria-label="Note inspector"] p',
      () => page.locator('dialog').getByRole('button', { name: 'Save note', exact: true }).click(),
      body,
    )
    await panel.locator('[aria-label="Close inspector"]').click()
    if (i) {
      samples.zoom.push(zoom)
      samples.palette.push(palette)
      samples.narrow.push(narrow)
      samples.select.push(select)
      samples.save.push(save)
    }
  }
  await page.reload()
  await expect(page.locator(graph)).toContainText('5000 nodes')
  await page.keyboard.press('Control+k')
  await page.getByLabel('Search notes').fill('Synthetic gallery edit 3')
  await expect(page.locator('dialog .note-row')).toHaveCount(1)
  await expect(page.locator('dialog .note-row')).toContainText('Museum Visit')
  expect(errors).toEqual([])
  console.log(
    JSON.stringify({
      edition,
      count,
      graphButtons,
      paletteRows: rows,
      importAndGraphMs: +initial.toFixed(1),
      medianMs: Object.fromEntries(
        Object.entries(samples).map(([label, values]) => [label, median(values)]),
      ),
    }),
  )
})
