import { expect, test, type Locator, type Page } from '@playwright/test'
import sample from '../../../fixtures/all-workspaces-v2.json'

const button = (root: Page | Locator, name: string) =>
  root.getByRole('button', { name, exact: true })

async function examples(page: Page) {
  await page.goto('/')
  await button(page, 'Load fictional examples').click()
  const graph = page.getByRole('region', { name: 'Knowledge graph' })
  const inspector = page.getByRole('complementary', { name: 'Note inspector' })
  await expect(inspector.getByRole('heading', { name: 'About Me' })).toBeVisible()
  await expect(graph.getByText('37 nodes', { exact: true })).toBeVisible()
  await expect(graph.getByText('83 connections', { exact: true })).toBeVisible()
  return { graph, inspector, mira: button(graph, 'Open Mira') }
}

async function center(locator: Locator) {
  const rect = await locator.boundingBox()
  if (!rect) throw new Error('Missing graph element')
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
}

async function drag(page: Page, locator: Locator) {
  const board = page.getByRole('group', { name: 'Graph canvas' })
  await expect
    .poll(() =>
      board
        .locator('canvas')
        .evaluate(
          (canvas: HTMLCanvasElement) =>
            canvas.width ===
              Math.round(canvas.clientWidth * Math.min(2, window.devicePixelRatio)) &&
            canvas.height ===
              Math.round(canvas.clientHeight * Math.min(2, window.devicePixelRatio)),
        ),
    )
    .toBe(true)
  const { x, y } = await center(locator)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 44, y + 26, { steps: 8 })
  await page.mouse.up()
  return { x: x + 44, y: y + 26 }
}

async function near(node: Locator, point: { x: number; y: number }) {
  await expect
    .poll(async () => {
      const current = await center(node)
      return Math.hypot(current.x - point.x, current.y - point.y)
    })
    .toBeLessThan(2)
}

test('global drag persists while local exploration, filtering and zoom leave it intact', async ({
  page,
}) => {
  const { graph, inspector, mira } = await examples(page)
  await button(inspector, 'Close inspector').click()
  const saved = await drag(page, mira)
  await near(mira, saved)
  await expect(inspector).toBeHidden()
  await mira.click()
  await expect(inspector.getByRole('heading', { name: 'Mira' })).toBeVisible()
  await button(graph, 'Local').click()
  const links = sample.personal.links.filter((edge) => edge.includes('mira'))
  await expect(graph.getByText(links.length + 1 + ' nodes', { exact: true })).toBeVisible()
  await near(mira, await drag(page, mira))
  await button(graph, 'Global').click()
  await button(inspector, 'Close inspector').click()
  await near(mira, saved)

  const canvas = graph.getByRole('group', { name: 'Graph canvas' })
  await canvas.hover({ position: { x: 9, y: 200 } })
  await page.mouse.wheel(0, -120)
  await expect(button(graph, 'Reset zoom')).not.toHaveText('100%')
  await button(graph, 'Fit graph').click()
  await near(mira, saved)
  await button(graph, 'Filters').click()
  await graph.getByRole('checkbox', { name: 'Relationships' }).uncheck()
  await expect(mira).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(button(graph, 'Filters')).toBeFocused()
  await button(graph, 'Filters').click()
  await button(graph, 'Clear filters').click()
  await page.keyboard.press('Escape')
  await near(mira, saved)

  await page.reload()
  await expect(mira).toBeVisible()
  await near(mira, saved)
})

test('keyboard navigation, focus mode and display settings are usable without dragging', async ({
  page,
}) => {
  const { graph, inspector, mira } = await examples(page)
  await button(inspector, 'Close inspector').click()
  await button(graph, 'Solo focus').press('Enter')
  await expect(button(graph, 'Exit solo focus')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(button(graph, 'Solo focus')).toBeFocused()
  await button(graph, 'Graph display settings').press('Enter')
  const labels = graph.getByRole('checkbox', { name: 'Show labels' })
  await labels.press('Space')
  await expect(labels).not.toBeChecked()
  await page.keyboard.press('Escape')
  await expect(button(graph, 'Graph display settings')).toBeFocused()
  await mira.focus()
  await page.keyboard.press('ArrowRight')
  await expect(mira).not.toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await expect(mira).toBeFocused()
  const before = await center(mira)
  await page.keyboard.press('Shift+ArrowRight')
  await near(mira, { ...before, x: before.x + 10 })
  await page.keyboard.press('Enter')
  await expect(inspector.getByRole('heading', { name: 'Mira' })).toBeVisible()
  await page.reload()
  await button(graph, 'Graph display settings').click()
  await expect(labels).not.toBeChecked()
})

test.describe('touch graph', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })
  test('pan, pinch and tap keep the selected note above the sheet', async ({ page }) => {
    const { graph, inspector, mira } = await examples(page)
    await button(inspector, 'Close inspector').tap()
    const board = graph.getByRole('group', { name: 'Graph canvas' })
    // Closing the sheet resizes the graph. Wait for ResizeObserver to repaint
    // the backing canvas before measuring the note's initial coordinates.
    await expect
      .poll(() =>
        board
          .locator('canvas')
          .evaluate(
            (canvas: HTMLCanvasElement) =>
              canvas.height ===
              Math.round(canvas.clientHeight * Math.min(2, window.devicePixelRatio)),
          ),
      )
      .toBe(true)
    const c = await center(board)
    const start = await center(mira)
    const cdp = await page.context().newCDPSession(page)
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', xs: number[]) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: xs.map((x, id) => ({ id, x, y: c.y })),
      })
    try {
      await touch('touchStart', [8])
      await touch('touchMove', [40])
      await touch('touchEnd', [])
      await near(mira, { ...start, x: start.x + 32 })
      await touch('touchStart', [c.x - 42, c.x + 42])
      await touch('touchMove', [c.x - 68, c.x + 68])
      await touch('touchEnd', [])
      await expect(button(graph, 'Reset zoom')).not.toHaveText('100%')
      await expect(inspector).toBeHidden()
    } finally {
      await cdp.detach()
    }
    await button(graph, 'Fit graph').tap()
    await near(mira, start)
    await mira.tap()
    await expect(inspector.getByRole('heading', { name: 'Mira' })).toBeVisible()
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 })
      await expect
        .poll(async () => {
          const note = await mira.boundingBox()
          const sheet = await inspector.boundingBox()
          return (
            !!note &&
            !!sheet &&
            note.y + note.height <= sheet.y &&
            note.x >= 0 &&
            note.x + note.width <= width
          )
        })
        .toBe(true)
    }
  })
})
