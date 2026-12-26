import { expect, test, type Page } from '@playwright/test'
import domain from '../../../fixtures/legacy-domain-v1.json'
import { syntheticLibrary } from '../tests/library-fixture'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const table = (page: Page) => page.getByRole('table', { name: 'Effect on current library' })
const file = (page: Page) => page.getByLabel('Choose a file')

async function choose(page: Page, value: unknown) {
  await button(page, 'Import & Export').click()
  await file(page).setInputFiles({
    name: 'library.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(value)),
  })
}

async function confirm(page: Page) {
  await button(page, 'Confirm replacement').click()
  await expect(page.getByRole('dialog')).toBeHidden()
}

type Counts = [added: number, changed: number, removed: number]
async function impact(page: Page, notes: Counts, edges: Counts, collections: Counts = [0, 0, 0]) {
  const heading = page.getByRole('heading', { name: 'Review replacement' })
  await expect(heading).toBeFocused()
  await expect(heading).toHaveAccessibleDescription(/^Replace /)
  const summary = table(page)
  await expect(summary.getByRole('columnheader')).toHaveText([
    'Records',
    'Added',
    'Changed',
    'Removed',
  ])
  await expect(summary.getByRole('rowheader')).toHaveText(['Notes', 'Connections', 'Collections'])
  await expect(summary.getByRole('cell')).toHaveText(
    [...notes, ...edges, ...collections].map(String),
  )
  await expect(page.getByRole('dialog')).not.toContainText('Museum Visit Geometry')
}

test('replacement review counts the full effect before cancel, repeated import and undo', async ({
  page,
}) => {
  await page.goto('/')
  const original = syntheticLibrary(4)
  await choose(page, original)
  await impact(page, [5, 0, 0], [4, 0, 0])
  await confirm(page)

  // Replacing Domain removes the excluded Geometry note and its bridge, leaving Personal intact.
  await choose(page, domain)
  await expect(page.getByRole('dialog')).toContainText('Replace only Domain Knowledge')
  await impact(page, [42, 0, 1], [99, 0, 1])
  await page.keyboard.press('Tab')
  await expect(button(page, 'Cancel')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(button(page, 'Import & Export')).toBeFocused()

  const changed = structuredClone(original)
  changed.notes[1].body = 'A second visit.'
  changed.notes[3] = { ...changed.notes[3], id: 'concert', title: 'Concert' }
  changed.edges = changed.edges.filter((e) => e.id !== 'chain-3')
  changed.edges[1].to = 'mira'
  await choose(page, changed)
  await impact(page, [1, 1, 1], [0, 1, 1])
  await page.setViewportSize({ width: 320, height: 640 })
  await expect(table(page)).toBeVisible()
  expect(
    await page.getByRole('dialog').evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1)
  await button(page, 'Cancel').click()
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.reload()
  await choose(page, changed)
  await impact(page, [1, 1, 1], [0, 1, 1])
  await confirm(page)
  await choose(page, changed)
  await impact(page, [0, 0, 0], [0, 0, 0])
  await button(page, 'Cancel').click()

  await button(page, 'Import & Export').click()
  await button(page, 'Undo last import').click()
  await impact(page, [1, 1, 1], [1, 1, 0])
  await confirm(page)
  await choose(page, original)
  await impact(page, [0, 0, 0], [0, 0, 0])
  await confirm(page)
})

test('keyboard review distinguishes settings and collection renames at 320px', async ({ page }) => {
  await page.goto('/')
  const original = syntheticLibrary(12)
  await choose(page, original)
  await confirm(page)
  await page.setViewportSize({ width: 320, height: 640 })
  const menu = button(page, 'Toggle navigation')
  const summary = 'This also changes included subjects and view preferences.'
  const dialog = page.getByRole('dialog')
  const review = async (candidate: typeof original) => {
    await menu.press('Enter')
    await choose(page, candidate)
  }
  const accept = async () => {
    await page.keyboard.press('Tab')
    await expect(button(page, 'Cancel')).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(button(page, 'Confirm replacement')).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(dialog).toBeHidden()
  }

  const candidate = structuredClone(original)
  candidate.included.push('stats')
  candidate.options.connected.labels = !original.options.connected.labels
  await review(candidate)
  await impact(page, [0, 0, 0], [0, 0, 0])
  await expect(table(page)).toHaveAccessibleDescription(summary)
  await expect(dialog.getByText(summary)).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(button(page, 'Cancel')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(dialog).toBeHidden()

  // The same settings are still pending after Cancel. Keep the excluded name private.
  const rename = 'Synthetic geometry collection'
  candidate.collections.find((c) => c.id === 'math')!.name = rename
  await review(candidate)
  await impact(page, [0, 0, 0], [0, 0, 0], [0, 1, 0])
  await expect(table(page)).toHaveAccessibleDescription(summary)
  await expect(dialog).not.toContainText(rename)
  expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await accept()

  await review(candidate)
  await impact(page, [0, 0, 0], [0, 0, 0])
  await expect(table(page)).toHaveAccessibleDescription('')
  await expect(dialog.getByText(/This also changes/)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()

  await menu.press('Enter')
  await button(page, 'Import & Export').press('Enter')
  await button(page, 'Undo last import').press('Enter')
  await impact(page, [0, 0, 0], [0, 0, 0], [0, 1, 0])
  await expect(table(page)).toHaveAccessibleDescription(summary)
  await expect(dialog).not.toContainText(rename)
  await accept()
  await review(original)
  await impact(page, [0, 0, 0], [0, 0, 0])
  await expect(table(page)).toHaveAccessibleDescription('')
  await page.keyboard.press('Escape')
})

test('a pending read clears errors, blocks competing imports and can be dismissed safely', async ({
  page,
}) => {
  await page.goto('/')
  await button(page, 'Import & Export').click()
  const dialog = page.getByRole('dialog')
  const undo = button(page, 'Undo last import')
  await undo.click()
  await expect(dialog.getByRole('alert')).toContainText('no earlier import')
  // Hold file reads at a deterministic boundary. No device speed or loading time assumptions.
  await page.evaluate(() => {
    const original = File.prototype.text
    File.prototype.text = async function () {
      const release = new Promise<void>((resolve) =>
        window.addEventListener('resume-read', () => resolve(), { once: true }),
      )
      const contents = await original.call(this)
      await release
      window.dispatchEvent(new Event('read-complete'))
      return contents
    }
  })
  await file(page).setInputFiles({
    name: 'draft.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from('A synthetic draft.'),
  })
  await expect(dialog.getByRole('status')).toContainText('Reading')
  await expect(dialog.getByRole('alert')).toHaveCount(0)
  await expect(file(page)).toBeDisabled()
  await expect(undo).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await button(page, 'Import & Export').click()
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        window.addEventListener('read-complete', () => requestAnimationFrame(() => resolve()), {
          once: true,
        })
        window.dispatchEvent(new Event('resume-read'))
      }),
  )
  await expect(file(page)).toBeEnabled()
  await expect(undo).toBeEnabled()
  await button(page, 'Close dialog').click()

  // The inline JSON path also respects the gate on File.text(). Large
  // reviews have a separate cancellation check at the worker boundary.
  await choose(page, syntheticLibrary(150))
  await expect(dialog.getByRole('status')).toContainText('Reading')
  await expect(undo).toBeDisabled()
  await page.evaluate(() => window.dispatchEvent(new Event('resume-read')))
  await impact(page, [151, 0, 0], [150, 0, 0])
  await button(page, 'Cancel').click()
  await expect(page.getByText('0 notes · 0 connections')).toBeVisible()
})
