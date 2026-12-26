import type { Collection, Edge, Note, Projection } from './types'

export interface Point {
  x: number
  y: number
}
export interface Size {
  width: number
  height: number
}
export interface Camera extends Point {
  zoom: number
}
export interface Frame extends Size {
  center: Point
  scale: number
}
export interface Filters {
  excluded: string[]
  tag: string
  starred: boolean
}

export const allNotes: Filters = { excluded: [], tag: '', starred: false }
export const fitCamera: Camera = { x: 0, y: 0, zoom: 1 }
export const minZoom = 0.4
export const maxZoom = 4
// Above this size use smaller canvas markers, never a subset of the notes.
export const denseThreshold = 256

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))

// All inputs are already workspace-scoped. Never look up an endpoint in the library.
function subset(scope: Projection, notes: Note[]): Projection {
  const ids = new Set(notes.map((note) => note.id))
  return {
    collections: scope.collections,
    notes,
    edges: scope.edges.filter((edge) => ids.has(edge.from) && ids.has(edge.to)),
  }
}

export function filterGraph(scope: Projection, filters: Filters) {
  const hidden = new Set(filters.excluded)
  return subset(
    scope,
    scope.notes.filter(
      (note) =>
        !hidden.has(note.c) &&
        (!filters.starred || note.star) &&
        (!filters.tag || note.tags.includes(filters.tag)),
    ),
  )
}

export function neighbors(edges: Edge[], id: string) {
  const ids = new Set([id])
  for (const { from, to } of edges) {
    if (from === id) ids.add(to)
    if (to === id) ids.add(from)
  }
  return ids
}

export function neighborhood(scope: Projection, id: string) {
  const ids = neighbors(scope.edges, id)
  return subset(
    scope,
    scope.notes.filter((note) => ids.has(note.id)),
  )
}

// Leave room for controls, including the second status row on narrow screens.
export function frameFor({ width, height }: Size): Frame {
  const top = Math.min(84, Math.max(64, width * 0.1), height * 0.31)
  const bottom = width < 560 && height >= 360 ? 94 : top
  const w = Math.max(1, width - Math.max(56, 0.12 * width))
  const h = Math.max(1, height - top - bottom)
  return {
    center: { x: width / 2, y: top + h / 2 },
    width: w,
    height: h,
    scale: clamp(Math.sqrt((w * h) / 440000), 0.42, 1.15),
  }
}

// Panning is in CSS pixels. Zooming preserves the point under the cursor or
// midpoint between fingers, even when a pinch also moves across the surface.
export function zoomAt(
  camera: Camera,
  factor: number,
  center: Point,
  from = center,
  to = from,
): Camera {
  const zoom = clamp(camera.zoom * factor, minZoom, maxZoom)
  const ratio = zoom / camera.zoom
  return {
    x: to.x - center.x + (camera.x + center.x - from.x) * ratio,
    y: to.y - center.y + (camera.y + center.y - from.y) * ratio,
    zoom,
  }
}

export function toScreen(point: Point, frame: Frame, camera: Camera): Point {
  return {
    x: frame.center.x + camera.x + (point.x / 1000 - 0.5) * frame.width * camera.zoom,
    y: frame.center.y + camera.y + (point.y / 760 - 0.5) * frame.height * camera.zoom,
  }
}

export function movePoint(start: Point, delta: Point, frame: Frame, zoom: number): Point {
  return {
    x: clamp(start.x + (delta.x * 1000) / frame.width / zoom, 0, 1000),
    y: clamp(start.y + (delta.y * 760) / frame.height / zoom, 0, 760),
  }
}

const center = { x: 500, y: 380 }
function orbit(index: number, count: number, radius: number): Point {
  const angle = (2 * Math.PI * index) / count + (count === 2 ? Math.PI : -Math.PI / 2)
  return {
    x: center.x + 1000 * radius * Math.cos(angle),
    y: center.y + 760 * radius * Math.sin(angle),
  }
}

// New entries may not have coordinates yet. Anchor them around their collection
// without updating any saved positions or writing a temporary layout to disk.
function positions(notes: Note[]) {
  const result = new Map<string, Point>()
  const anchors = new Map<string, Point>()
  const groups = new Map([...new Set(notes.map((note) => note.c))].map((id, i) => [id, i]))
  const occupied = new Set<string>()
  const cell = (p: Point) => Math.round(p.x / 65) + ',' + Math.round(p.y / 65)
  for (const note of notes) {
    if (note.x === undefined || note.y === undefined) continue
    // Legacy layouts can contain coordinates beyond the reference plane.
    const point = { x: clamp(note.x, 0, 1000), y: clamp(note.y, 0, 760) }
    result.set(note.id, point)
    if (note.c === note.id || !anchors.has(note.c)) anchors.set(note.c, point)
    occupied.add(cell(point))
  }
  const next = new Map<string, number>()
  notes.forEach((note, i) => {
    if (result.has(note.id)) return
    const anchor =
      anchors.get(note.c) ??
      (groups.size === 1 ? center : orbit(groups.get(note.c)!, groups.size, 0.29))
    let point =
      notes.length === 1 ? center : notes.length <= 6 ? orbit(i, notes.length, 0.26) : anchor
    let slot = next.get(note.c) ?? 0
    // The golden angle opens space around busy hubs. A second, finer spiral
    // keeps dense libraries usable without limiting the number of entries.
    while (occupied.has(cell(point)) && slot < 240) {
      slot++
      const r = 72 * Math.sqrt(slot)
      point = {
        x: clamp(anchor.x + r * Math.cos(slot * 2.4), 35, 965),
        y: clamp(anchor.y + r * Math.sin(slot * 2.4), 35, 725),
      }
    }
    if (slot === 240) point = orbit(i * 0.61803398875, 1, 0.45 * Math.sqrt((i + 1) / notes.length))
    next.set(note.c, slot)
    result.set(note.id, point)
    occupied.add(cell(point))
  })
  return result
}

function compact(points: Map<string, Point>) {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity
  for (const { x, y } of points.values()) {
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }
  const w = Math.max(400, maxX - minX + 90)
  const h = Math.max(320, maxY - minY + 85)
  for (const [id, { x, y }] of points) {
    points.set(id, {
      x: 500 + ((x - (minX + maxX) / 2) * 1000) / w,
      y: 380 + ((y - (minY + maxY) / 2) * 760) / h,
    })
  }
}

export interface Placed {
  note: Note
  collection: Collection
  point: Point
  hub: boolean
  size: number
}

export function arrange(
  scope: Projection,
  frame: Frame,
  localTo: string | null,
  filtered: boolean,
): Placed[] {
  const collections = new Map(scope.collections.map((c) => [c.id, c]))
  const homes = new Map<string, Note[]>()
  for (const note of scope.notes) {
    if (!homes.has(note.home)) homes.set(note.home, [])
    homes.get(note.home)!.push(note)
  }
  const pair = homes.size > 1 && !localTo
  const vertical = frame.width < frame.height * 1.1
  const points = new Map<string, Point>()
  if (localTo) {
    let i = 0
    const count = scope.notes.length - 1
    for (const note of scope.notes) {
      const radius = count > 10 && i % 2 ? 0.3 : 0.43
      points.set(note.id, note.id === localTo ? center : orbit(i++, count, radius))
    }
  } else {
    let panel = 0
    for (const group of homes.values()) {
      const origin = positions(group)
      if (filtered || pair) compact(origin)
      for (const [id, point] of origin) {
        if (pair) {
          const axis = vertical ? 'y' : 'x'
          const length = vertical ? 760 : 1000
          point[axis] = (panel * length + point[axis]) / homes.size
        }
        points.set(id, point)
      }
      panel++
    }
  }
  const density = Math.min(1, Math.sqrt(denseThreshold / scope.notes.length))
  return scope.notes.map((note) => {
    const hub = (note.size ?? 0) >= 40 || (scope.notes.length <= 6 && !localTo)
    const base = hub ? Math.max(48, note.size ?? 0) : Math.max(localTo ? 28 : 12, note.size ?? 24)
    return {
      note,
      collection: collections.get(note.c)!,
      point: points.get(note.id)!,
      hub,
      size: base * (pair && scope.notes.length > 20 ? 0.75 : 1) * density,
    }
  })
}

export interface Orb extends Placed, Point {
  radius: number
  selected: boolean
}

export function projectNode(node: Placed, frame: Frame, camera: Camera, selected: boolean): Orb {
  const size = selected ? 65 : node.size
  const radius = (size / 2) * (0.2 + 0.8 * frame.scale) * Math.min(1.9, camera.zoom ** 0.65)
  return {
    ...node,
    ...toScreen(node.point, frame, camera),
    selected,
    radius: Math.max(1.25, radius),
  }
}

// Use the closest center when touch targets overlap. Screen positions already
// include pan, zoom and any temporary layout, so no world-space lookup is needed.
export function nearestMarker(nodes: Orb[], point: Point, touch: boolean) {
  let best: Orb | undefined
  let distance = Infinity
  const minimum = touch ? 14 : 5
  for (const node of nodes) {
    const dx = point.x - node.x
    const dy = point.y - node.y
    const radius = Math.max(minimum, node.radius)
    if (Math.abs(dx) > radius || Math.abs(dy) > radius) continue
    const squared = dx * dx + dy * dy
    if (squared <= radius * radius && squared < distance) {
      best = node
      distance = squared
    }
  }
  return best
}

interface Rect extends Point, Size {}
export interface Caption extends Rect {
  font: number
  weight: number
}

export function intersects(a: Rect, b: Rect, gap = 0) {
  return (
    Math.abs(a.x - b.x) * 2 < a.width + b.width + 2 * gap &&
    Math.abs(a.y - b.y) * 2 < a.height + b.height + 2 * gap
  )
}

// Most dots and notes span roughly one cell. Include both ends of each range,
// leaving exact edge contact and requested clearance to intersects().
const cellSize = 32
function cells({ x, y, width, height }: Rect, gap: number) {
  return {
    left: Math.floor((x - width / 2 - gap) / cellSize),
    right: Math.floor((x + width / 2 + gap) / cellSize),
    top: Math.floor((y - height / 2 - gap) / cellSize),
    bottom: Math.floor((y + height / 2 + gap) / cellSize),
  }
}

// A fresh instance belongs to one layout or paint pass. Never retain screen
// coordinates across changes to the projection, camera or selection.
export class CollisionGrid {
  private readonly rows = new Map<number, Map<number, Rect[]>>()

  add(rect: Rect) {
    const { left, right, top, bottom } = cells(rect, 0)
    for (let y = top; y <= bottom; y++) {
      let row = this.rows.get(y)
      if (!row) {
        row = new Map()
        this.rows.set(y, row)
      }
      for (let x = left; x <= right; x++) {
        const bucket = row.get(x)
        if (bucket) bucket.push(rect)
        else row.set(x, [rect])
      }
    }
  }

  overlaps(rect: Rect, gap = 0) {
    const { left, right, top, bottom } = cells(rect, gap)
    for (let y = top; y <= bottom; y++) {
      const row = this.rows.get(y)
      if (!row) continue
      for (let x = left; x <= right; x++) {
        const bucket = row.get(x)
        if (!bucket) continue
        for (const other of bucket) if (intersects(rect, other, gap)) return true
      }
    }
    return false
  }
}

export type Measure = (title: string, font: number, weight: number) => number

// Keep labels at readable screen sizes. Lower-priority captions yield space
// instead of overlapping. Keyboard focus and pointer hover promote a caption.
export function placeLabels(
  nodes: Orb[],
  size: Size,
  frame: Frame,
  measure: Measure,
  show: boolean,
  hot: string | null,
  bridges: Set<string>,
) {
  const occupied = new CollisionGrid()
  const labels = new Map<string, Caption>()
  const priority = (n: Orb) =>
    (n.note.id === hot ? 100 : 0) +
    (n.selected ? 50 : 0) +
    (n.hub ? 20 : 0) +
    (bridges.has(n.note.id) ? 10 : 0) +
    5 -
    (n.note.rank ?? 1)
  const visible = nodes.filter(
    (n) => n.x >= 0 && n.x <= size.width && n.y >= 0 && n.y <= size.height,
  )
  const order = (a: Orb, b: Orb) => priority(b) - priority(a) || b.radius - a.radius
  // Measure at most one representative per text-sized area in a dense view.
  // Selected and focused notes always get their own placement attempt.
  const dense = nodes.length > denseThreshold
  const queue: Orb[] = []
  const representatives = new Map<number, Orb>()
  const columns = Math.floor(size.width / 84) + 1
  for (const n of visible) {
    const d = n.radius * 2 + (n.selected ? 20 : n.hub ? 10 : 3)
    const square = { x: n.x, y: n.y, width: d, height: d }
    occupied.add(square)
    if (!dense || n.selected || n.note.id === hot) queue.push(n)
    else if (show) {
      const cell = Math.floor(n.y / 32) * columns + Math.floor(n.x / 84)
      const current = representatives.get(cell)
      if (!current || order(n, current) < 0) representatives.set(cell, n)
    }
  }
  for (const n of representatives.values()) queue.push(n)
  queue.sort(order)
  const top = frame.center.y - frame.height / 2 - 4
  const bottom = frame.center.y + frame.height / 2 + 4
  for (const n of queue) {
    const highlighted = n.note.id === hot || n.selected
    if (!highlighted && !show) continue
    const bold = n.selected || n.hub
    const font = (n.selected ? 16 : n.hub ? 15 : 13) - (frame.scale < 0.85 ? 1 : 0)
    const weight = bold ? 650 : 525
    const width = Math.min(
      Math.ceil(measure(n.note.title, font, weight)) + 6,
      size.width * 0.56,
      225,
    )
    const height = font + 5
    const offset = n.radius + (n.selected ? 16 : n.hub ? 10 : 7)
    const dx = offset + width / 2
    const dy = offset + height / 2
    const cx = clamp(n.x, width / 2 + 5, size.width - width / 2 - 5)
    const candidates = [
      [cx, n.y + dy],
      [cx, n.y - dy],
      [n.x + dx, n.y],
      [n.x - dx, n.y],
    ]
    if (highlighted || n.hub) {
      candidates.push(
        [n.x + dx * 0.8, n.y + dy],
        [n.x - dx * 0.8, n.y + dy],
        [n.x + dx * 0.8, n.y - dy],
        [n.x - dx * 0.8, n.y - dy],
        [n.x + dx, n.y + 9],
        [n.x + dx, n.y - 9],
        [n.x - dx, n.y + 9],
        [n.x - dx, n.y - 9],
      )
    }
    const options = candidates
      .map(([x, y]) => ({ x, y, width, height, font, weight }))
      .filter(
        (c) =>
          c.x - width / 2 > 2 &&
          c.x + width / 2 < size.width - 2 &&
          c.y - height / 2 > top &&
          c.y + height / 2 < bottom,
      )
    // Try a few nearby offsets on a dense canvas. A caption must clear both
    // the existing captions and the actual circles at the current zoom.
    const clear = (c: Caption) => !occupied.overlaps(c, 1)
    let place = options.find(clear)
    if (!place && (highlighted || n.hub)) {
      for (const distance of [5, 10, 15, 20, 25]) {
        for (const [x, y] of [
          [distance, 0],
          [-distance, 0],
          [0, distance],
          [0, -distance],
        ]) {
          place = options
            .map((c) => ({ ...c, x: c.x + x, y: c.y + y }))
            .find(
              (c) =>
                c.x - width / 2 > 2 &&
                c.x + width / 2 < size.width - 2 &&
                c.y - height / 2 > top &&
                c.y + height / 2 < bottom &&
                clear(c),
            )
          if (place) break
        }
        if (place) break
      }
    }
    // A selected note still needs a name on a crowded phone. A raised
    // caption may mask a dot, never another caption or a hub.
    if (!place && highlighted) {
      const protectedAreas = [
        ...labels.values(),
        ...visible
          .filter((node) => node.hub || node.selected)
          .map((node) => ({
            x: node.x,
            y: node.y,
            width: 2 * node.radius,
            height: 2 * node.radius,
          })),
      ]
      place = options.find((c) => !protectedAreas.some((r) => intersects(c, r, 1)))
    }
    if (place) {
      labels.set(n.note.id, place)
      occupied.add(place)
    }
  }
  return labels
}
