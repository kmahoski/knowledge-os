import { expect, test, type Page } from '@playwright/test'
import { syntheticLibrary } from '../tests/library-fixture'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function loadNotes(page: Page, trashed = false) {
  const db = syntheticLibrary(130)
  // Exercise date grouping, long recent lists, and metadata copied from a hidden subject.
  for (const note of db.notes) {
    note.date ??= '2020-04-12'
    note.star = true
    if (trashed) note.trashed = true
  }
  db.recent.connected = db.notes.map((n) => n.id)
  await page.goto('/')
  await button(page, 'Import & Export').click()
  await page.getByLabel('Choose a file').setInputFiles({
    name: 'scoped-library.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(db)),
  })
  await button(page, 'Confirm replacement').click()
  await expect(page.getByRole('dialog')).toBeHidden()
}

test('search wraps, opens the last match and keeps focus and counts across pages', async ({
  page,
}) => {
  await loadNotes(page)
  const search = button(page, 'Search')
  await search.click()
  const dialog = page.getByRole('dialog')
  const field = dialog.getByLabel('Search notes')
  const matches = dialog.locator('.note-row')
  const current = dialog.locator('[aria-current="true"]')
  const count = dialog.getByRole('status')
  await expect(count).toHaveText('130 results · 1–50')
  await expect(matches).toHaveCount(50)
  await expect(current).toContainText('Mira')
  await field.press('ArrowUp')
  await expect(count).toHaveText('130 results · 101–130')
  await expect(matches).toHaveCount(30)
  await expect(button(page, 'Next results')).toBeDisabled()
  await expect(current).toContainText('Field note 129')
  await expect(current).toBeInViewport()
  await expect(field).toBeFocused()
  await expect(field).toBeInViewport()
  await field.press('ArrowDown')
  await expect(current).toContainText('Mira')
  await button(page, 'Next results').press('Enter')
  await expect(current).toContainText('Field note 50')
  await expect(field).toBeFocused()
  await field.press('ArrowUp')
  await expect(current).toContainText('Field note 49')
  await expect(current).toBeInViewport()
  await field.press('ArrowDown')
  await expect(count).toHaveText('130 results · 51–100')
  await button(page, 'Previous results').press('Space')
  await expect(current).toContainText('Mira')
  await field.fill('Museum Visit')
  await expect(count).toHaveText('1 result')
  await expect(dialog).not.toContainText('Museum Visit Geometry')
  await field.fill('#excluded-math')
  await expect(count).toHaveText('0 results')
  await expect(matches).toHaveCount(0)
  await field.press('Escape')
  await expect(search).toBeFocused()
  await search.click()
  await field.press('ArrowUp')
  await field.press('Enter')
  const panel = page.getByRole('complementary', { name: 'Note inspector' })
  await expect(panel.getByRole('heading', { name: 'Field note 129' })).toBeVisible()
})

test('note lists retain filters and timeline headings across pages and hide excluded metadata', async ({
  page,
}) => {
  await loadNotes(page)
  await button(page, 'All Notes').click()
  const main = page.getByRole('main')
  const count = main.getByRole('status')
  const rows = main.locator('.note-row')
  const next = button(page, 'Next results')
  const tags = main.getByLabel('Filter by tag')
  await expect(count).toHaveText('130 results · 1–50')
  await expect(rows).toHaveCount(50)
  await expect(tags).not.toContainText('excluded-math')
  await next.press('Enter')
  await expect(rows.first()).toBeFocused()
  await expect(rows.first()).toContainText('Field note 50')
  await page.keyboard.press('ArrowUp')
  await expect(rows.last()).toBeFocused()
  await expect(rows.last()).toContainText('Field note 49')
  await page.keyboard.press('ArrowDown')
  await expect(count).toHaveText('130 results · 51–100')
  await main.getByLabel('Filter notes').fill('Field note 129')
  await expect(count).toHaveText('1 result')
  await expect(rows.first()).toContainText('Field note 129')
  await main.getByLabel('Filter notes').clear()
  await expect(count).toHaveText('130 results · 1–50')
  await next.click()
  await tags.selectOption('gallery')
  await expect(count).toHaveText('2 results')
  await main.getByLabel('Filter by collection').selectOption('memories')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Museum Visit')

  await button(page, 'Timeline').click()
  await next.click()
  await expect(main.getByRole('heading', { name: '2020', exact: true })).toBeVisible()
  await next.click()
  await expect(rows).toHaveCount(30)
  await expect(rows.last()).toContainText('Museum Visit')
  await main.getByLabel('Year', { exact: true }).selectOption('2018')
  await expect(count).toHaveText('1 result')
  await main.getByText('Event dates', { exact: true }).click()
  await main.getByLabel('From', { exact: true }).fill('2018-04-13')
  await expect(count).toHaveText('0 results')
  for (const view of ['Starred', 'Recent']) {
    await button(page, view).click()
    await expect(count).toHaveText('130 results · 1–50')
    await main.getByLabel('Filter notes').press('ArrowUp')
    await expect(rows.last()).toBeFocused()
    await expect(rows.last()).toContainText('Field note 129')
    await expect(main).not.toContainText('Museum Visit Geometry')
  }
})

test('Trash keeps every scoped record recoverable on later pages', async ({ page }) => {
  await loadNotes(page, true)
  await button(page, 'Trash').click()
  const main = page.getByRole('main')
  const restore = main.getByRole('button', { name: 'Restore', exact: true })
  await expect(restore).toHaveCount(50)
  await restore.first().press('ArrowUp')
  await expect(restore).toHaveCount(30)
  await expect(restore.last()).toBeFocused()
  await expect(main).not.toContainText('Museum Visit Geometry')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('complementary', { name: 'Note inspector' })).toContainText(
    'Field note 129',
  )
})

test('Connected keeps the edition name readable beside the domain picker', async ({ page }) => {
  const { edition } = await import('../lib/identity')
  await loadNotes(page)
  await page.evaluate(async () => {
    await document.fonts.ready
  })
  const desktop = page.locator('.sidebar .brand button').first()
  await expect(desktop).toHaveText(edition)
  const margin = await desktop.evaluate(
    (button) =>
      button.closest('aside')!.getBoundingClientRect().right - button.getBoundingClientRect().right,
  )
  expect(margin).toBeGreaterThanOrEqual(10)
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 640 })
    await expect(button(page, 'Choose domains')).toBeVisible()
    const brand = page.locator('.compact-brand')
    await expect(brand).toBeVisible()
    await expect(brand).toHaveText(edition)
    expect(await brand.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  }
})
