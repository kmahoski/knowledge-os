import { test, expect, type Locator, type Page } from '@playwright/test'

const button = (container: Page | Locator, name: string) =>
  container.getByRole('button', { name, exact: true })
const inspector = (page: Page) => page.getByRole('complementary', { name: 'Note inspector' })
const field = (page: Page, label: string) =>
  page.getByRole('dialog').getByLabel(label, { exact: true })

async function create(page: Page, title: string, collection: string) {
  await button(page, 'New Note').click()
  await field(page, 'Title').fill(title)
  await field(page, 'Collection').selectOption(collection)
  await button(page, 'Save note').click()
  await expect(page.getByRole('dialog')).toBeHidden()
}

test('wiki links need a choice on duplicate titles and keep their ID through rename and removal', async ({
  page,
}) => {
  await page.goto('/')
  await create(page, 'Mira', 'people')
  await create(page, 'Mira', 'ideas')
  await button(page, 'New Note').click()
  await field(page, 'Title').fill('Museum Visit')
  await field(page, 'Collection').selectOption('memories')
  await field(page, 'Event date').fill('2018-04-12')
  const prose = 'I went with [[Mira]].'
  await field(page, 'Note body').fill(prose)
  await button(page, 'Save note').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('alert')).toContainText('Choose a note')
  const target = dialog.getByRole('combobox', { name: /Which note should/ })
  const id = await target.getByRole('option', { name: /Relationships/ }).getAttribute('value')
  expect(id).toBeTruthy()
  await target.selectOption(id!)
  await button(dialog, 'Save note').click()

  const panel = inspector(page)
  await button(panel, 'Open Note').click()
  await button(dialog.getByRole('paragraph'), 'Mira').click()
  await expect(panel.getByText('Relationships', { exact: true })).toBeVisible()
  await button(panel, 'Edit').click()
  await field(page, 'Title').fill('Mira Park')
  await button(dialog, 'Save note').click()
  await button(panel, 'Museum Visit').click()
  await button(panel, 'Unlink Mira Park').click()
  await expect(button(panel, 'Unlink Mira Park')).toHaveCount(0)
  await button(panel, 'Edit').click()
  await expect(field(page, 'Note body')).toHaveValue(prose)
  await field(page, 'Note body').fill(prose + ' Quiet galleries.')
  await field(page, 'Note body').press('Control+s')
  await expect(dialog).toBeHidden()
  await page.reload()
  await button(page, 'Open Museum Visit').click()
  await expect(panel.getByRole('heading', { name: 'Museum Visit' })).toBeVisible()
  await expect(panel.getByRole('button', { name: /^Unlink / })).toHaveCount(0)
  await button(panel, 'Edit').click()
  await expect(field(page, 'Event date')).toHaveValue('2018-04-12')
  await expect(field(page, 'Note body')).toHaveValue(prose + ' Quiet galleries.')
})

test('Markdown preview keeps prose, renders ordinary links, and never loads embedded content', async ({
  page,
}) => {
  let externalRequests = 0
  await page.route('https://example.invalid/**', (route) => {
    externalRequests++
    return route.abort()
  })
  await page.goto('/')
  await button(page, 'New Note').click()
  await field(page, 'Title').fill('Gallery notes')
  const text = [
    '## Afternoon',
    '**Paintings** and [Museum](https://example.invalid/visit)',
    '![image](https://example.invalid/image.png)',
    '<iframe src="https://example.invalid/embed"></iframe>',
    '[unsafe](javascript:void(0))',
  ].join('\n\n')
  const dialog = page.getByRole('dialog')
  await field(page, 'Note body').fill(text)
  await button(dialog, 'Preview').click()
  await expect(dialog.getByRole('heading', { name: 'Afternoon' })).toBeVisible()
  await expect(dialog.locator('strong').filter({ hasText: 'Paintings' })).toBeVisible()
  await expect(dialog.getByRole('link', { name: 'Museum' })).toHaveAttribute(
    'href',
    'https://example.invalid/visit',
  )
  await expect(dialog.getByRole('link', { name: 'unsafe' })).toHaveCount(0)
  await expect(dialog.locator('iframe,img,script')).toHaveCount(0)
  await button(dialog, 'Write').click()
  await expect(field(page, 'Note body')).toHaveValue(text)
  expect(externalRequests).toBe(0)
})

async function generate(page: Page) {
  await button(page, 'Text to Graph').click()
  const dialog = page.getByRole('dialog')
  await button(dialog, 'Try example').click()
  await button(dialog, 'Generate graph').click()
  return dialog
}

test('Personal analysis allows cancellation, concept selection and rejection of all proposed links', async ({
  page,
}) => {
  await page.goto('/')
  const dialog = await generate(page)
  await expect(button(dialog, 'Concepts · 9')).toBeVisible()
  await button(dialog, 'Show evidence for Mira').click()
  await expect(
    dialog.getByText('Mira and I took our film cameras on a lake walk.', { exact: true }),
  ).toBeVisible()
  page.once('dialog', (prompt) => prompt.accept())
  await button(dialog, 'Cancel').click()
  await expect(page.getByText('0 notes · 0 connections', { exact: true })).toBeVisible()
  await generate(page)
  await dialog.getByRole('checkbox', { name: 'Include Mira', exact: true }).uncheck()
  await button(dialog, 'Links · 18').click()
  await button(dialog, 'Skip all links').click()
  await button(dialog, 'Add to graph').click()
  await expect(dialog).toBeHidden()
  await page.reload()
  const graph = page.getByRole('region', { name: 'Knowledge graph' })
  await expect(graph.getByText('8 nodes', { exact: true })).toBeVisible()
  await expect(graph.getByText('0 connections', { exact: true })).toBeVisible()
  await expect(button(graph, 'Open Mira')).toHaveCount(0)
})

test('Domain analysis reuses two sample notes when the complete proposal is accepted', async ({
  page,
}) => {
  await page.goto('/')
  await button(page, 'Switch workspace, Personal').click()
  await button(page, 'Domain Knowledge').click()
  await expect(button(page, 'Switch workspace, Domain Knowledge')).toBeVisible()
  await button(page, 'Load fictional examples').click()
  const graph = page.getByRole('region', { name: 'Knowledge graph' })
  await expect(graph.getByText('42 nodes', { exact: true })).toBeVisible()
  const dialog = await generate(page)
  await expect(button(dialog, 'Concepts · 8')).toBeVisible()
  await expect(button(dialog, 'Links · 15')).toBeVisible()
  await button(dialog, 'Add to graph').click()
  await expect(dialog).toBeHidden()
  await page.reload()
  await expect(graph.getByText('48 nodes', { exact: true })).toBeVisible()
  await expect(graph.getByText('114 connections', { exact: true })).toBeVisible()
  await expect(button(graph, 'Open Graph Neural Networks')).toHaveCount(1)
})
