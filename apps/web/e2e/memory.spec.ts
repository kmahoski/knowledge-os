import { expect, test, type Page, type Locator } from '@playwright/test'
import { edition } from '../lib/identity'

const click = (where: Page | Locator, name: string) =>
  where.getByRole('button', { name, exact: true }).click()
const field = (p: Page, label: string) => p.getByRole('dialog').getByLabel(label, { exact: true })
const panel = (p: Page) => p.getByRole('complementary', { name: 'Note inspector' })
const heading = (p: Page, name: string) => panel(p).getByRole('heading', { name, exact: true })
async function capture(p: Page, type: string, title: string, body: string) {
  await click(p, 'Reflect')
  await click(p, type)
  await field(p, 'Title').fill(title)
  await field(p, 'Note body').fill(body)
}
async function save(p: Page, title: string) {
  await click(p, 'Save note')
  await expect(p.getByRole('dialog')).toBeHidden()
  await expect(heading(p, title)).toBeVisible()
}
async function connect(p: Page, title: string) {
  await click(p, 'Link notes')
  await field(p, 'Find notes to connect').fill(title)
  await field(p, title).check()
}
async function switchTo(p: Page, view: string) {
  await p.getByRole('button', { name: /Switch workspace/ }).click()
  await click(p, view)
  await expect(p.getByRole('dialog')).toBeHidden()
}
async function seed(p: Page) {
  await p.goto('/')
  await expect(p.getByText('0 notes · 0 connections')).toBeVisible()
  await expect(p).toHaveTitle('Knowledge Graph · ' + edition)
  await expect(p.getByRole('button', { name: 'Switch workspace, Personal' })).toBeVisible()
  await capture(p, 'Person', 'Mira', 'Gallery walks')
  await save(p, 'Mira')
  await capture(p, 'Memory', 'Museum Visit', 'We looked at the paintings.')
  await field(p, 'Event date').fill('2018-04-12')
  await field(p, 'Tags').fill('art, gallery')
  await connect(p, 'Mira')
  await save(p, 'Museum Visit')
  await expect(panel(p).getByText('Apr 12, 2018')).toBeVisible()
}
test.use({ timezoneId: 'America/Los_Angeles' })
test('a blank introduction and dated self-reflection preserve the author’s words', async ({
  page,
}) => {
  await page.goto('/')
  await click(page, 'Reflect')
  await click(page, 'About Me')
  await expect(field(page, 'Title')).toHaveValue('About Me')
  await expect(field(page, 'Note body')).toHaveValue('')
  await field(page, 'Note body').fill('I sketch buildings.')
  await save(page, 'About Me')
  const prose = 'I value shared time. I leave Sundays free for drawing with friends.'
  await capture(page, 'Self-reflection', 'Time together', prose)
  await field(page, 'Event date').fill('2018-05-12')
  await connect(page, 'About Me')
  await save(page, 'Time together')
  await page.reload()
  await click(page, 'Open About Me')
  await click(panel(page), 'Time together')
  await expect(panel(page)).toContainText('May 12, 2018')
  await click(panel(page), 'Edit')
  await expect(field(page, 'Note body')).toHaveValue(prose)
})

test('a concert memory links to a friend, a place and a piece of music', async ({ page }) => {
  await page.goto('/')
  await capture(page, 'Person', 'Mira', '')
  await save(page, 'Mira')
  await capture(page, 'Everyday life', 'Lake Hall', 'A small stage')
  await save(page, 'Lake Hall')
  await capture(page, 'Preference', 'Evening Waltz', 'I like the quiet last verse.')
  await save(page, 'Evening Waltz')
  await capture(page, 'Memory', 'Concert', 'We heard [[Evening Waltz]] at [[Lake Hall]].')
  await field(page, 'Event date').fill('2016-09-06')
  await connect(page, 'Mira')
  await save(page, 'Concert')
  await page.reload()
  await click(page, 'Open Mira')
  await click(panel(page), 'Concert')
  await expect(panel(page)).toContainText('Sep 6, 2016')
  await expect(panel(page).getByRole('heading', { name: 'Outgoing links 3' })).toBeVisible()
  await click(panel(page), 'Lake Hall')
  await click(panel(page), 'Concert')
  await click(panel(page), 'Evening Waltz')
  await expect(panel(page)).toContainText('I like the quiet last verse.')
})

test('Personal memory survives reload, four retrieval paths, trash and recovery', async ({
  page,
}) => {
  await seed(page)
  await page.reload()
  await click(page, 'Timeline')
  await page.getByLabel('Year', { exact: true }).selectOption('2018')
  await page.getByLabel('Filter by collection').selectOption('memories')
  await page.getByLabel('Filter by tag').selectOption('gallery')
  await page
    .getByRole('main')
    .getByRole('button', { name: /Museum Visit/ })
    .click()
  await expect(heading(page, 'Museum Visit')).toBeVisible()
  await click(panel(page), 'Close inspector')
  await page.keyboard.press('Control+k')
  await field(page, 'Search notes').fill('paintings 2018')
  await page.keyboard.press('Enter')
  await expect(heading(page, 'Museum Visit')).toBeVisible()
  await click(panel(page), 'Close inspector')
  await click(page, 'Open Museum Visit')
  await expect(panel(page).getByText('Apr 12, 2018')).toBeVisible()
  await click(page, 'Open Mira')
  await expect(panel(page).getByRole('heading', { name: 'Backlinks 1' })).toBeVisible()
  await click(panel(page), 'Museum Visit')
  await expect(heading(page, 'Museum Visit')).toBeVisible()
  await click(page, 'Open Mira')
  await click(panel(page), 'Move to Trash')
  await expect(page.getByText('0 connections', { exact: true })).toBeVisible()
  await page.reload()
  await click(page, 'Trash')
  await click(page, 'Restore')
  await click(panel(page), 'Museum Visit')
  await expect(heading(page, 'Museum Visit')).toBeVisible()
})

test('offline relaunch, capture, editing, analysis and Connected exclusions keep both ends intact', async ({
  page,
  context,
}) => {
  test.setTimeout(Math.max(test.info().timeout, 55000))
  await seed(page)
  await capture(page, 'Preference', 'Quiet galleries', 'I can hear my own thoughts.')
  await save(page, 'Quiet galleries')
  await capture(page, 'Idea', 'Sound Map', 'Record the galleries.')
  await save(page, 'Sound Map')
  await switchTo(page, 'Domain Knowledge')
  await click(page, 'New Note')
  await field(page, 'Title').fill('Graph Theory')
  await field(page, 'Collection').selectOption('math')
  await save(page, 'Graph Theory')
  await switchTo(page, 'Connected')
  await click(page, 'Open Sound Map')
  await click(panel(page), 'Edit')
  await connect(page, 'Graph Theory')
  await save(page, 'Sound Map')
  await expect(panel(page).getByText('Cross-link')).toBeVisible()
  await click(page, 'Choose domains')
  await field(page, 'Mathematics').uncheck()
  await click(page, 'Apply selection')
  await expect(page.getByRole('button', { name: 'Open Graph Theory' })).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
  await page.close()
  await context.setOffline(true)
  const offline = await context.newPage()
  await offline.goto('/')
  await click(offline, 'Open Sound Map')
  await expect(panel(offline).getByText('Cross-link')).toHaveCount(0)
  await click(panel(offline), 'Edit')
  await field(offline, 'Note body').fill('Added a field recording.')
  await save(offline, 'Sound Map')
  await click(offline, 'Choose domains')
  await field(offline, 'Mathematics').check()
  await click(offline, 'Apply selection')
  await click(offline, 'Open Sound Map')
  await expect(panel(offline).getByText('Added a field recording.')).toBeVisible()
  await expect(panel(offline).getByText('Cross-link')).toBeVisible()
  await click(panel(offline), 'Unlink Graph Theory')
  await expect(panel(offline).getByText('Cross-link')).toHaveCount(0)
  await switchTo(offline, 'Personal')
  await capture(offline, 'Journal', 'Sketchbook', '## Afternoon')
  await field(offline, 'Event date').fill('2018-04-13')
  await save(offline, 'Sketchbook')
  await offline.reload()
  await click(offline, 'Search')
  await field(offline, 'Search notes').fill('#gallery')
  await field(offline, 'Search notes').press('Enter')
  await expect(heading(offline, 'Museum Visit')).toBeVisible()
  await click(offline, 'Text to Graph')
  await click(offline, 'Try example')
  await click(offline, 'Generate graph')
  await expect(offline.getByText('Links · 18', { exact: true })).toBeVisible()
})

test('two tabs preserve the failed draft and leave the successful save intact', async ({
  page,
  context,
}) => {
  await seed(page)
  const other = await context.newPage()
  await other.goto('/')
  await click(other, 'Open Museum Visit')
  await click(panel(other), 'Edit')
  await field(other, 'Note body').fill('An uncommitted draft')
  await click(panel(page), 'Edit')
  await field(page, 'Note body').fill('First tab saved')
  await save(page, 'Museum Visit')
  await click(other, 'Save note')
  await expect(other.getByRole('dialog').getByRole('alert')).toContainText('another tab')
  await expect(field(other, 'Note body')).toHaveValue('An uncommitted draft')
  const [draft] = await Promise.all([
    other.waitForEvent('download'),
    click(other, 'Download unsaved draft'),
  ])
  await draft.delete()
  await page.reload()
  await click(page, 'Open Museum Visit')
  await expect(panel(page)).toContainText('First tab saved')
})

test('keyboard and responsive surfaces have working controls without horizontal overflow', async ({
  page,
}) => {
  await page.goto('/')
  await click(page, 'Search')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Search', exact: true })).toBeFocused()
  await click(page, 'Load fictional examples')
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [768, 1024],
    [390, 844],
    [320, 640],
  ]) {
    await page.setViewportSize({ width, height })
    await expect(heading(page, 'About Me')).toBeVisible()
    if (width <= 960) {
      await click(page, 'Toggle navigation')
      await expect(page.getByRole('dialog').getByRole('button', { name: 'Timeline' })).toBeVisible()
      await page.keyboard.press('Escape')
    }
    await click(panel(page), 'Edit')
    await expect(field(page, 'Title')).toBeVisible()
    const sizes = await page.evaluate(() =>
      [...document.querySelectorAll('html,body,dialog[open],main')].map(
        (el) => el.scrollWidth - el.clientWidth,
      ),
    )
    expect(Math.max(...sizes)).toBeLessThanOrEqual(1)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toBeHidden()
  }
})
