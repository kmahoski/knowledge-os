import assert from 'node:assert/strict'
import test from 'node:test'
import sample from '../../../fixtures/all-workspaces-v2.json'
import {
  allNotes,
  arrange,
  CollisionGrid,
  filterGraph,
  fitCamera,
  frameFor,
  intersects,
  maxZoom,
  minZoom,
  movePoint,
  nearestMarker,
  neighborhood,
  placeLabels,
  projectNode,
  toScreen,
  zoomAt,
  type Point,
} from '../lib/geometry'
import type { Projection } from '../lib/types'
import { project } from '../lib/core'
import { syntheticLibrary } from './library-fixture'

const homeGraphs = (['personal', 'domain'] as const).map((home) => ({
  collections: sample[home].collections.map((c) => ({ ...c, home })),
  notes: sample[home].nodes.map((n) => ({ ...n, home, created: n.updated })),
}))
const both: Projection = {
  collections: homeGraphs.flatMap((g) => g.collections),
  notes: homeGraphs.flatMap((g) => g.notes),
  edges: [...sample.personal.links, ...sample.domain.links, ...sample.bridges].map(
    ([from, to], i) => ({ id: String(i), from, to }),
  ),
}
const personal = filterGraph(both, {
  ...allNotes,
  excluded: sample.domain.collections.map((c) => c.id),
})

test('filters and Local use only visible endpoints in either direction', () => {
  assert.equal(personal.notes.length, 37)
  assert.equal(personal.edges.length, 83)
  const math = filterGraph(both, {
    ...allNotes,
    excluded: sample.domain.collections.filter((c) => c.id !== 'math').map((c) => c.id),
  })
  assert.equal(math.notes.length, 45)
  assert.equal(math.edges.length, 97)
  assert.ok(neighborhood(math, 'graphs').notes.some((note) => note.id === 'sound'))
  assert.ok(!neighborhood(personal, 'sound').notes.some((note) => note.id === 'graphs'))
  const ai = filterGraph(both, {
    ...allNotes,
    excluded: sample.personal.collections.map((c) => c.id),
  })
  assert.equal(neighborhood(ai, 'ml').notes.length, 13)
  const starred = filterGraph(personal, { excluded: [], tag: 'identity', starred: true })
  assert.ok(starred.notes.every((n) => n.star && n.tags.includes('identity')))
  assert.ok(starred.notes.some((n) => n.id === 'about'))
  assert.equal(both.edges.length, 187)
})

test('temporary projections do not write positions to the original entries', () => {
  const before = structuredClone(both)
  for (const size of [
    { width: 900, height: 530 },
    { width: 390, height: 650 },
  ]) {
    const frame = frameFor(size)
    const combined = arrange(both, frame, null, false)
    const key = size.width > size.height ? 'x' : 'y'
    const threshold = key === 'x' ? 500 : 380
    assert.ok(
      combined.every((n) =>
        n.note.home === 'personal' ? n.point[key] < threshold : n.point[key] > threshold,
      ),
    )
    const circle = arrange(neighborhood(both, 'sound'), frame, 'sound', true)
    assert.deepEqual(circle.find((n) => n.note.id === 'sound')?.point, { x: 500, y: 380 })
    arrange(filterGraph(both, { ...allNotes, starred: true }), frame, null, true)
    const global = arrange(personal, frame, null, false)
    assert.ok(global.every((n) => n.point.x === n.note.x && n.point.y === n.note.y))
  }
  assert.deepEqual(both, before)
})

test('dense layouts retain every scoped marker and prioritize selected and focused labels', () => {
  const db = syntheticLibrary(5000)
  const scope = project(db)
  const size = { width: 1280, height: 720 }
  const frame = frameFor(size)
  const nodes = arrange(scope, frame, null, false).map((node) =>
    projectNode(node, frame, fitCamera, node.note.id === 'museum'),
  )
  assert.equal(nodes.length, 5000)
  assert.ok(!nodes.some((n) => n.note.id === 'hidden-math'))
  assert.equal(nearestMarker(nodes, nodes.at(-1)!, false)?.note.id, 'entry-4999')
  let measurements = 0
  const labels = placeLabels(
    nodes,
    size,
    frame,
    (text) => {
      measurements++
      return text.length * 7
    },
    true,
    'entry-4999',
    new Set(),
  )
  assert.ok(labels.has('museum') && labels.has('entry-4999'))
  assert.ok(measurements < 500, 'measured every title instead of visible label candidates')
  assert.ok(db.notes.every((n) => n.x === undefined && n.y === undefined))
})

test('overlapping touch targets pick the nearest marker after panning and zooming', () => {
  const frame = frameFor({ width: 400, height: 500 })
  const [a, b] = arrange(personal, frame, null, false)
  const camera = { x: 40, y: -30, zoom: 1.5 }
  const first = projectNode({ ...a, size: 4 }, frame, camera, false)
  const second = { ...first, note: b.note, x: first.x + 9 }
  const nodes = [first, second]
  assert.equal(nearestMarker(nodes, { x: first.x + 6, y: first.y }, true), second)
  assert.equal(nearestMarker(nodes, { x: first.x - 10, y: first.y }, true), first)
  assert.equal(nearestMarker(nodes, { x: first.x - 10, y: first.y }, false), undefined)
  assert.equal(nearestMarker(nodes, { x: first.x, y: first.y - 15 }, true), undefined)
})

test('two authored entries are spaced apart, deterministic and ready for inspection', () => {
  const [a, b] = personal.notes
  const authored = {
    ...personal,
    notes: [
      { ...a, title: 'Mira', c: 'people', x: undefined, y: undefined, size: undefined },
      {
        ...b,
        title: 'Museum Visit',
        date: '2018-04-12',
        c: 'memories',
        x: undefined,
        y: undefined,
        size: undefined,
      },
    ],
    edges: [{ id: 'visit', from: b.id, to: a.id }],
  }
  const size = { width: 320, height: 315 }
  const frame = frameFor(size)
  const placed = arrange(authored, frame, null, false)
  assert.deepEqual(placed, arrange(authored, frame, null, false))
  assert.ok(placed.every((n) => n.hub))
  const nodes = placed.map((node) => projectNode(node, frame, fitCamera, node.note.id === b.id))
  const labels = placeLabels(nodes, size, frame, (t) => t.length * 8, true, null, new Set())
  assert.equal(labels.size, 2)
  assert.ok(!intersects(labels.get(a.id)!, labels.get(b.id)!))
})

test('collision queries include the gap across cell borders and allow exact contact', () => {
  const occupied = new CollisionGrid()
  occupied.add({ x: 20, y: -32, width: 20, height: 64 })
  const dot = { x: 36, y: -32, width: 8, height: 8 }
  assert.equal(occupied.overlaps(dot, 2), false)
  assert.equal(occupied.overlaps(dot, 3), true)
  assert.equal(occupied.overlaps({ ...dot, x: 34 }), false)
  assert.equal(occupied.overlaps({ ...dot, x: 33.99 }), true)
  assert.equal(occupied.overlaps({ ...dot, x: 20, y: 4 }), false)
  assert.equal(occupied.overlaps({ ...dot, x: 20, y: 4 }, 1), true)
  assert.equal(new CollisionGrid().overlaps(dot, 3), false)
})

test('incremental label and dot placement matches a full rectangle scan', () => {
  const occupied = new CollisionGrid()
  const accepted = [{ x: 0, y: 0, width: 225, height: 20 }]
  occupied.add(accepted[0])
  for (let i = 0; i < 1000; i++) {
    // Include fractional zoom coordinates, offscreen nodes and wide captions.
    const candidate = {
      x: ((i * 173) % 961) - 128.25,
      y: ((i * 67) % 541) - 64.5,
      width: [8, 35, 78, 225][i % 4],
      height: [8, 35, 18, 21][i % 4],
    }
    const gap = [3, 0, 1, 1][i % 4]
    const blocked = accepted.some((rect) => intersects(rect, candidate, gap))
    assert.equal(occupied.overlaps(candidate, gap), blocked, 'mismatch at candidate ' + i)
    if (!blocked) {
      accepted.push(candidate)
      occupied.add(candidate)
    }
  }
})

test('captions remain separate across narrow, tablet and desktop graph areas', () => {
  for (const [width, height] of [
    [320, 300],
    [390, 375],
    [768, 580],
    [715, 650],
    [850, 830],
    [1200, 830],
  ]) {
    const size = { width, height }
    const frame = frameFor(size)
    for (const scope of [personal, both]) {
      const placement = arrange(scope, frame, null, false)
      const nodes = placement.map((node) =>
        projectNode(node, frame, fitCamera, node.note.id === 'about'),
      )
      const labels = placeLabels(nodes, size, frame, (t) => t.length * 7, true, null, new Set())
      assert.ok(labels.has('about'))
      const boxes = [...labels.values()]
      for (const [i, box] of boxes.entries()) {
        assert.ok(box.x - box.width / 2 >= 0 && box.x + box.width / 2 <= width)
        assert.ok(box.y - box.height / 2 >= 0 && box.y + box.height / 2 <= height)
        assert.ok(boxes.slice(i + 1).every((other) => !intersects(box, other)))
      }
      const hidden = placeLabels(nodes, size, frame, (t) => t.length * 7, false, null, new Set())
      assert.deepEqual([...hidden.keys()], ['about'])
    }
  }
})

function near(result: Point, expected: Point) {
  assert.ok(Math.hypot(result.x - expected.x, result.y - expected.y) < 1e-6)
}

test('wheel zoom preserves its anchor, pinch translates it, and drags invert the zoom', () => {
  const frame = frameFor({ width: 720, height: 640 })
  const initial = { x: 36, y: -15, zoom: 1.25 }
  const point = { x: 290, y: 440 }
  const cursor = toScreen(point, frame, initial)
  const zoom = zoomAt(initial, 1.4, frame.center, cursor)
  near(toScreen(point, frame, zoom), cursor)
  const midpoint = { x: cursor.x + 8, y: cursor.y - 43 }
  const pinch = zoomAt(zoom, 0.85, frame.center, cursor, midpoint)
  near(toScreen(point, frame, pinch), midpoint)
  const delta = { x: 46, y: -18 }
  const moved = movePoint(point, delta, frame, pinch.zoom)
  near(toScreen(moved, frame, pinch), { x: midpoint.x + delta.x, y: midpoint.y + delta.y })
  assert.equal(zoomAt(pinch, 0, frame.center).zoom, minZoom)
  assert.equal(zoomAt(pinch, 500, frame.center).zoom, maxZoom)
})
