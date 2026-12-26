import { expect, test, type Locator, type Page } from '@playwright/test'
import { project } from '../lib/core'
import { arrange, fitCamera, frameFor, toScreen } from '../lib/geometry'
import type { Library } from '../lib/types'
import { syntheticLibrary } from '../tests/library-fixture'

const button = (root: Page | Locator, name: string) =>
  root.getByRole('button', { name, exact: true })

async function load(page: Page, db: Library) {
  await page.goto('/')
  await button(page, 'Import & Export').click()
  await page.getByLabel('Choose a file').setInputFiles({
    name: 'synthetic.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(db)),
  })
  await button(page, 'Confirm replacement').click()
  await expect(page.getByRole('dialog')).toBeHidden()
  const graph = page.getByRole('region', { name: 'Knowledge graph' })
  const board = graph.getByRole('group', { name: 'Graph canvas' })
  const inspector = page.getByRole('complementary', { name: 'Note inspector' })
  await expect(board).toHaveAttribute('data-dense', 'true')
  return { graph, board, inspector }
}

test('5,000 notes remain reachable via graph keys, search and temporary views', async ({
  page,
}) => {
  const { graph, board, inspector } = await load(page, syntheticLibrary(5000))
  const first = button(board, 'Open Mira')
  const last = button(board, 'Open Field note 4999')
  await expect(graph.getByText('5000 nodes')).toBeVisible()
  await expect(graph.getByText('4999 connections')).toBeVisible()
  await expect(first).toBeVisible()
  expect(await board.locator('[data-note]').count()).toBeLessThan(500)
  await first.press('End')
  await expect(last).toBeFocused()
  await last.press('ArrowRight')
  await expect(first).toBeFocused()
  await first.press('ArrowLeft')
  await expect(last).toBeFocused()
  await last.press('Enter')
  await expect(inspector.getByRole('heading', { name: 'Field note 4999' })).toBeVisible()
  await button(graph, 'Local').click()
  await expect(graph.getByText('2 nodes')).toBeVisible()
  await button(graph, 'Global').click()
  await button(graph, 'Filters').click()
  await graph.getByLabel('Filter by tag').selectOption('gallery')
  await expect(graph.getByText('2 nodes')).toBeVisible()
  await button(graph, 'Clear filters').click()
  await page.keyboard.press('Escape')
  await expect(graph.getByText('5000 nodes')).toBeVisible()
  await button(page, 'Search').click()
  const query = page.getByLabel('Search notes')
  await query.fill('Museum Visit')
  await expect(page.getByRole('dialog')).not.toContainText('Museum Visit Geometry')
  await query.press('Enter')
  await expect(button(board, 'Open Museum Visit')).toHaveAttribute('aria-pressed', 'true')
  await expect(inspector.getByRole('heading', { name: 'Museum Visit', exact: true })).toBeVisible()
})

async function boardBounds(board: Locator) {
  await expect
    .poll(() =>
      board.locator('canvas').evaluate((el: HTMLCanvasElement) => {
        const scale = Math.min(2, window.devicePixelRatio)
        return (
          el.width === Math.round(el.clientWidth * scale) &&
          el.height === Math.round(el.clientHeight * scale)
        )
      }),
    )
    .toBe(true)
  const rect = await board.boundingBox()
  if (!rect) throw new Error('Missing graph canvas')
  return rect
}

test.describe('dense marker interactions', () => {
  test.use({ hasTouch: true, viewport: { width: 1280, height: 720 } })
  test('tap an unlabeled marker and persist a global drag across reload', async ({ page }) => {
    const db = syntheticLibrary(400)
    db.view = 'personal'
    db.options.personal.labels = false
    const { board, inspector } = await load(page, db)
    const bounds = await boardBounds(board)
    const frame = frameFor(bounds)
    const placed = arrange(project(db), frame, null, false)
    const marker = placed.find((n) => n.note.id === 'entry-2')!
    const point = toScreen(marker.point, frame, fitCamera)
    await expect(button(board, 'Open Field note 2')).toHaveCount(0)
    await page.touchscreen.tap(bounds.x + point.x, bounds.y + point.y)
    await expect(
      inspector.getByRole('heading', { name: 'Field note 2', exact: true }),
    ).toBeVisible()
    await button(inspector, 'Close inspector').click()
    await boardBounds(board)

    const mira = button(board, 'Open Mira')
    const center = () =>
      mira.evaluate((el) => {
        const box = el.getBoundingClientRect()
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
      })
    const start = await center()
    await page.mouse.move(start.x, start.y)
    await page.mouse.down()
    await page.mouse.move(start.x + 36, start.y + 20, { steps: 6 })
    await page.mouse.up()
    const distance = async () => {
      const end = await center()
      return Math.hypot(end.x - start.x - 36, end.y - start.y - 20)
    }
    await expect.poll(distance).toBeLessThan(2)
    await expect(inspector).toBeHidden()
    await page.reload()
    await expect(mira).toBeVisible()
    await expect.poll(distance).toBeLessThan(2)
  })
})
