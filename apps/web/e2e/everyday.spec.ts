import { chromium, expect, test, type Page, type Locator } from '@playwright/test'
import { rm } from 'node:fs/promises'
import { edition } from '../lib/identity'
import { blank } from '../lib/core'

const button = (where: Locator | Page, name: string) =>
  where.getByRole('button', { name, exact: true })
const click = (where: Locator | Page, name: string) => button(where, name).click()
const dlg = (p: Page) => p.getByRole('dialog')
const panel = (p: Page) => p.getByRole('complementary', { name: 'Note inspector' })

test('load, promote and hide examples; review local suggestions and revisit a starred entry', async ({
  page,
}) => {
  await page.goto('/')
  await click(page, 'Load fictional examples')
  await click(panel(page), 'Edit')
  await dlg(page).getByLabel('Title', { exact: true }).fill('My introduction')
  await dlg(page).getByLabel('Tags').fill('museum')
  await click(page, 'Save note')
  await expect(dlg(page)).toBeHidden()
  await click(page, 'Switch workspace, Personal')
  await click(page, 'Hide Personal examples')
  await expect(page.getByText('1 node', { exact: true })).toBeVisible()
  await click(page, 'Reflect')
  await click(page, 'Everyday life')
  await dlg(page).getByLabel('Title', { exact: true }).fill('Gallery routine')
  await dlg(page).getByLabel('Tags').fill('museum')
  await click(page, 'Save note')
  await click(page, 'Discover')
  await expect(page.getByText('Shared tag #museum')).toBeVisible()
  await click(page, 'Dismiss')
  await expect(page.getByText('Shared tag #museum')).toHaveCount(0)
  await page.reload()
  await expect(page.getByText('0 connections', { exact: true })).toBeVisible()
  await click(page, 'Starred')
  await page
    .getByRole('main')
    .getByRole('button', { name: /My introduction/ })
    .click()
  await expect(panel(page)).toContainText('My introduction')
  await click(page, 'Switch workspace, Personal')
  await click(page, 'Show Personal examples')
  await expect(page.getByText('38 nodes', { exact: true })).toBeVisible()
  await expect(button(page, 'Open My introduction')).toBeVisible()
  await click(page, 'Open Gallery routine')
  await click(page, 'Open My introduction')
  await page.reload()
  await click(page, 'Recent')
  await expect(page.getByRole('main').getByRole('button').first()).toContainText('My introduction')
})

test('custom subjects, calendar range, Markdown draft and renaming do not move the note', async ({
  page,
}) => {
  await page.goto('/')
  await click(page, 'Switch workspace, Personal')
  await click(page, 'Domain Knowledge')
  await click(page, 'New collection')
  await dlg(page).getByLabel('Name').fill('Acoustics')
  await click(page, 'Save collection')
  await click(page, 'New Note')
  await dlg(page).getByLabel('Title', { exact: true }).fill('Echo')
  await dlg(page).getByLabel('Event date').fill('2018-04-12')
  await click(page, 'Save note')
  await expect(panel(page)).toContainText('Acoustics')
  await page.getByRole('button', { name: /^Acoustics/ }).click()
  await click(page, 'Rename')
  await dlg(page).getByLabel('Name').fill('Sound studies')
  await click(page, 'Save collection')
  await expect(page.getByRole('main')).toContainText('Echo')
  await page.getByText('Event dates', { exact: true }).click()
  await page.getByLabel('From', { exact: true }).fill('2018-04-13')
  await expect(page.getByRole('main')).not.toContainText('Echo')
  await page.getByLabel('From', { exact: true }).fill('2018-04-12')
  await expect(page.getByRole('main')).toContainText('Echo')
  await click(page, 'Import & Export')
  await page.getByLabel('Choose a file').setInputFiles({
    name: 'Question.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from('## Sketch\n\nWhy an echo?'),
  })
  await expect(dlg(page).getByLabel('Note body')).toHaveValue('## Sketch\n\nWhy an echo?')
  await click(page, 'Save note')
  await expect(panel(page)).toContainText('Question')
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    (async () => {
      await click(panel(page), 'Open Note')
      await click(page, 'Export note')
    })(),
  ])
  expect(file.suggestedFilename()).toBe(edition.replaceAll(' ', '-') + '-selected.md')
  await file.delete()
})

test('Discover connects a pair once and hides the link with its excluded subject', async ({
  page,
}) => {
  await page.goto('/')
  await click(page, 'Switch workspace, Personal')
  await click(page, 'Connected')
  for (const [title, collection] of [
    ['Concert idea', 'ideas'],
    ['Harmonics', 'math'],
  ]) {
    await click(page, 'New Note')
    await dlg(page).getByLabel('Title', { exact: true }).fill(title)
    await dlg(page).getByLabel('Collection').selectOption(collection)
    await dlg(page).getByLabel('Tags').fill('overtones')
    await click(page, 'Save note')
    await expect(dlg(page)).toBeHidden()
  }
  await click(page, 'Discover')
  await expect(page.getByText('Shared tag #overtones')).toBeVisible()
  await click(page, 'Connect')
  await expect(button(page, 'Connect')).toHaveCount(0)
  await page.reload()
  await click(page, 'Open Concert idea')
  await expect(button(panel(page), 'Unlink Harmonics')).toHaveCount(1)
  await click(page, 'Choose domains')
  await dlg(page).getByLabel('Mathematics').uncheck()
  await click(page, 'Apply selection')
  await expect(dlg(page)).toBeHidden()
  await click(page, 'Open Concert idea')
  await expect(panel(page)).not.toContainText('Harmonics')
  await click(page, 'Discover')
  await expect(page.getByText('No suggestions yet.', { exact: false })).toBeVisible()
  await click(page, 'Choose domains')
  await dlg(page).getByLabel('Mathematics').check()
  await click(page, 'Apply selection')
  await expect(dlg(page)).toBeHidden()
  await click(page, 'Open Concert idea')
  await expect(button(panel(page), 'Unlink Harmonics')).toHaveCount(1)
})

test('a persistent browser profile reopens offline after restart, with an installable manifest', async ({
  baseURL,
}, info) => {
  test.setTimeout(Math.max(test.info().timeout, 45000))
  const dir = info.outputPath('profile')
  const launch = (offline: boolean) =>
    chromium.launchPersistentContext(dir, {
      channel: process.env.PW_CHANNEL || 'chrome',
      headless: true,
      baseURL,
      offline,
      timezoneId: 'Pacific/Auckland',
    })
  let context = await launch(false)
  try {
    const page = await context.newPage()
    await page.goto('/')
    await click(page, 'New Note')
    await dlg(page).getByLabel('Title', { exact: true }).fill('Offline journal')
    await dlg(page).getByLabel('Event date').fill('2018-04-12')
    await click(page, 'Save note')
    await expect(panel(page)).toContainText('Apr 12, 2018')
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
    const cdp = await context.newCDPSession(page)
    const manifest = await cdp.send('Page.getAppManifest')
    expect(manifest.errors).toHaveLength(0)
    expect(JSON.parse(manifest.data!).name).toBe(edition)
    expect((await cdp.send('Page.getInstallabilityErrors')).installabilityErrors).toEqual([])
    await cdp.detach()
    await context.close()
    context = await launch(true)
    const fresh = await context.newPage()
    await fresh.goto('/')
    expect(await fresh.evaluate(() => navigator.onLine)).toBe(false)
    await click(fresh, 'Open Offline journal')
    await expect(panel(fresh)).toContainText('Apr 12, 2018')
    await click(panel(fresh), 'Edit')
    await dlg(fresh).getByLabel('Note body').fill('An offline edit')
    await click(fresh, 'Save note')
    await expect(panel(fresh)).toContainText('An offline edit')
    await fresh.reload()
    await click(fresh, 'Open Offline journal')
    await expect(panel(fresh)).toContainText('An offline edit')
  } finally {
    await context.close()
    await rm(dir, { recursive: true, force: true })
  }
})

test('Discover keyboard pages reach all pairs and recalculate after dismissal and connection', async ({
  page,
}) => {
  await page.goto('/')
  const db = blank()
  const now = '2026-12-23T10:00:00.000Z'
  db.notes = Array.from({ length: 8 }, (_, i) => ({
    id: 'n' + i,
    title: 'Entry ' + i,
    home: 'personal',
    c: 'life',
    created: now,
    updated: now,
    body: '',
    star: false,
    tags: ['gallery'],
  }))
  await click(page, 'Import & Export')
  await page.getByLabel('Choose a file').setInputFiles({
    name: 'dense.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(db)),
  })
  await click(page, 'Confirm replacement')
  await expect(dlg(page)).toBeHidden()
  await click(page, 'Discover')
  const rows = page.getByRole('article')
  const names = rows.getByRole('heading')
  await expect(rows).toHaveCount(20)
  const first = await names.allTextContents()
  const next = button(page, 'Next suggestions')
  const previous = button(page, 'Previous suggestions')
  await expect(previous).toBeDisabled()
  await next.press('Enter')
  await expect(rows).toHaveCount(8)
  await expect(next).toBeDisabled()
  await expect(page.getByRole('heading', { name: 'Suggested connections' })).toBeFocused()
  expect(new Set([...first, ...(await names.allTextContents())]).size).toBe(28)
  await previous.press('Space')
  await expect(rows).toHaveCount(20)
  expect(await names.allTextContents()).toEqual(first)
  await next.press('Enter')
  await click(rows.first(), 'Dismiss')
  await expect(rows).toHaveCount(20)
  await click(rows.first(), 'Connect')
  await expect(names.first()).not.toHaveText(first[0])
  await next.press('Enter')
  await expect(rows).toHaveCount(6)
})
