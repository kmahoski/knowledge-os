'use client'

import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from 'react'
import {
  Blend,
  BrainCircuit,
  Camera,
  ChartColumn,
  ChevronDown,
  CircleDot,
  CodeXml,
  Dna,
  Focus,
  Folder,
  GitFork,
  Globe,
  Heart,
  Leaf,
  Lightbulb,
  List,
  ListFilter,
  Maximize,
  Minimize,
  Minus,
  Plus,
  Scan,
  Sigma,
  SlidersHorizontal,
  UserRound,
  UsersRound,
  X,
  type LucideIcon,
} from 'lucide-react'
import {
  allNotes,
  arrange,
  CollisionGrid,
  denseThreshold,
  filterGraph,
  fitCamera,
  frameFor,
  maxZoom,
  minZoom,
  movePoint,
  nearestMarker,
  neighborhood,
  neighbors,
  placeLabels,
  projectNode,
  zoomAt,
  type Caption,
  type Filters,
  type Measure,
  type Orb,
  type Point,
  type Size,
} from '../lib/geometry'
import type { Projection } from '../lib/types'
import styles from './Graph.module.css'

type Settings = Record<string, string | number | boolean>

interface GraphProps {
  scope: Projection
  selected: string | null
  onSelect: (id: string | null) => void
  canMove: boolean
  onMove: (id: string, x: number, y: number) => void
  onList: () => void
  options: Settings
  onOptions: (settings: Settings) => void
  focusMode?: boolean
  onFocusMode?: (enabled: boolean) => void
}

const icons = new Map<string, LucideIcon>(
  Object.entries({
    BrainCircuit,
    Camera,
    ChartColumn,
    CodeXml,
    Dna,
    Heart,
    Leaf,
    Lightbulb,
    Sigma,
    UserRound,
    UsersRound,
  }),
)
const displaySettings = [
  ['labels', 'Show labels'],
  ['tags', 'Show tag dots'],
  ['dots', 'Dotted background'],
]
const keys: Record<string, Point> = {
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  ArrowRight: { x: 1, y: 0 },
  ArrowLeft: { x: -1, y: 0 },
}
type Menu = 'filters' | 'display' | 'bridges'
type Wire = { from: Orb; to: Orb; cross: boolean; id: string }
type Highlight = Set<string> | null

// Batch the background by stroke and collection color. Keep highlighted paths
// above the other connections and preserve the dashed cross-workspace cue.
function paintDense(
  ctx: CanvasRenderingContext2D,
  size: Size,
  wires: Wire[],
  nodes: Orb[],
  hot: string | null,
  lit: Highlight,
) {
  const links = new Path2D()
  const bridges = new Path2D()
  const direct = new Path2D()
  const directBridges = new Path2D()
  for (const { from, to, cross } of wires) {
    if (
      Math.max(from.x, to.x) < 0 ||
      Math.min(from.x, to.x) > size.width ||
      Math.max(from.y, to.y) < 0 ||
      Math.min(from.y, to.y) > size.height
    )
      continue
    const active = hot ? hot === from.note.id || hot === to.note.id : from.selected || to.selected
    const path = active ? (cross ? directBridges : direct) : cross ? bridges : links
    path.moveTo(from.x, from.y)
    path.lineTo(to.x, to.y)
  }
  function stroke(path: Path2D, cross: boolean, active: boolean) {
    ctx.strokeStyle = cross ? '#6d49e8' : '#626e99'
    ctx.setLineDash(cross ? [6, 4] : [])
    ctx.globalAlpha = active ? 0.9 : lit ? 0.06 : 0.16
    ctx.lineWidth = active ? 2 : 0.85
    ctx.stroke(path)
  }
  stroke(links, false, false)
  stroke(bridges, true, false)
  stroke(direct, false, true)
  stroke(directBridges, true, true)

  const markers = new Map<string, Path2D>()
  for (const { x, y, radius, collection, note, selected } of nodes) {
    if (
      selected ||
      x + radius < 0 ||
      x - radius > size.width ||
      y + radius < 0 ||
      y - radius > size.height
    )
      continue
    const color = collection.color + (lit && !lit.has(note.id) ? '66' : '')
    let path = markers.get(color)
    if (!path) {
      path = new Path2D()
      markers.set(color, path)
    }
    path.moveTo(x + radius, y)
    path.arc(x, y, radius, 0, 2 * Math.PI)
  }
  ctx.globalAlpha = 1
  for (const [color, path] of markers) {
    ctx.fillStyle = color
    ctx.fill(path)
  }
}

function paint(
  canvas: HTMLCanvasElement,
  size: Size,
  zoom: number,
  wires: Wire[],
  nodes: Orb[],
  captions: Map<string, Caption>,
  hot: string | null,
  lit: Highlight,
  tags: boolean,
) {
  if (!size.width || !size.height) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const ratio = Math.min(2, window.devicePixelRatio || 1)
  const width = Math.round(size.width * ratio)
  const height = Math.round(size.height * ratio)
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width
    canvas.height = height
  }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  ctx.clearRect(0, 0, size.width, size.height)
  if (nodes.length > denseThreshold) paintDense(ctx, size, wires, nodes, hot, lit)
  else
    wires.forEach(({ from, to, cross }, i) => {
      const direct = from.selected || to.selected
      const hover = hot === from.note.id || hot === to.note.id
      const same = from.collection.id === to.collection.id
      const gradient = ctx.createLinearGradient(from.x, from.y, to.x, to.y)
      gradient.addColorStop(0, from.collection.color)
      gradient.addColorStop(1, to.collection.color)
      ctx.strokeStyle = cross ? '#6d49e8' : gradient
      ctx.setLineDash(cross ? [6, 4] : [])
      ctx.globalAlpha = hover ? 0.9 : hot ? 0.14 : cross ? 0.82 : direct ? 0.61 : same ? 0.4 : 0.24
      ctx.lineWidth = (hover || cross ? 2.1 : direct ? 1.65 : same ? 1.25 : 1.05) * zoom ** 0.25
      const curve = ((i % 5) - 2) * 0.018
      ctx.beginPath()
      ctx.moveTo(from.x, from.y)
      ctx.quadraticCurveTo(
        (from.x + to.x) / 2 + curve * (from.y - to.y),
        (from.y + to.y) / 2 + curve * (to.x - from.x),
        to.x,
        to.y,
      )
      ctx.stroke()
    })
  ctx.setLineDash([])
  if (!tags || (nodes.length > 55 && zoom < 1.2)) return
  const occupied = new CollisionGrid()
  for (const caption of captions.values()) occupied.add(caption)
  for (const n of nodes) {
    occupied.add({ x: n.x, y: n.y, width: n.radius * 2, height: n.radius * 2 })
  }
  for (const node of nodes) {
    const seed = Array.from(node.note.id).reduce(
      (value, c) => (value * 11 + c.charCodeAt(0)) % 203,
      1,
    )
    node.note.tags.forEach((_, i) => {
      const angle = seed * 2.39 + i * 2.12
      const dist = node.radius + (24 + ((seed + 19 * i) % 46)) * zoom
      const x = node.x + dist * Math.cos(angle)
      const y = node.y + dist * Math.sin(angle)
      const spot = { x, y, width: 8, height: 8 }
      if (x < 8 || y < 8 || x > size.width - 8 || y > size.height - 8 || occupied.overlaps(spot, 3))
        return
      occupied.add(spot)
      const active = !lit || lit.has(node.note.id)
      ctx.strokeStyle = node.collection.color
      ctx.fillStyle = node.collection.color
      ctx.lineWidth = 1
      ctx.globalAlpha = active ? 0.29 : 0.08
      ctx.beginPath()
      ctx.moveTo(node.x, node.y)
      ctx.lineTo(x, y)
      ctx.stroke()
      ctx.globalAlpha = active ? 0.56 : 0.12
      ctx.beginPath()
      ctx.arc(x, y, (2.3 + ((seed + i) % 4) * 0.55) * Math.sqrt(zoom), 0, 2 * Math.PI)
      ctx.fill()
    })
  }
}

function pinch([a, b]: Point[]) {
  return {
    center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
  }
}

function relative(element: HTMLElement, event: Point) {
  const bounds = element.getBoundingClientRect()
  return { x: event.x - bounds.left, y: event.y - bounds.top }
}

export default function Graph({
  scope,
  selected,
  onSelect,
  onMove,
  canMove,
  onList,
  options,
  onOptions,
  focusMode = false,
  onFocusMode,
}: GraphProps) {
  const board = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const popup = useRef<HTMLDivElement>(null)
  const opener = useRef<HTMLButtonElement | null>(null)
  const focusButton = useRef<HTMLButtonElement>(null)
  const cursorButton = useRef<HTMLButtonElement>(null)
  const hintId = useId()
  const [size, setSize] = useState<Size>({ width: 0, height: 0 })
  const [measure, setMeasure] = useState<Measure>(
    () => (text: string, font: number) => text.length * font * 0.58,
  )
  const [camera, setCamera] = useState(fitCamera)
  const [local, setLocal] = useState(false)
  const [filters, setFilters] = useState(allNotes)
  const [menu, setMenu] = useState<Menu | null>(null)
  const [hover, setHover] = useState<string | null>(null)
  const [cursor, setCursor] = useState<string | null>(null)
  const [drag, setDrag] = useState<{ id: string; point: Point } | null>(null)
  const pointers = useRef(new Map<number, Point>())
  const pressed = useRef<string | null>(null)
  const gesture = useRef<{ start: Point; node?: Orb; camera: typeof fitCamera } | null>(null)
  const moved = useRef(false)

  const frame = useMemo(() => frameFor(size), [size])
  const filtered = useMemo(() => filterGraph(scope, filters), [scope, filters])
  const active = filtered.notes.find((n) => n.id === selected) ?? filtered.notes[0]
  const localTo = local && active ? active.id : null
  const visible = useMemo(
    () => (localTo ? neighborhood(filtered, localTo) : filtered),
    [filtered, localTo],
  )
  const selectedId = localTo ?? selected
  const count = filters.excluded.length + Number(!!filters.tag) + Number(filters.starred)
  const connected = new Set(scope.collections.map((c) => c.home)).size > 1
  const editable = canMove && !local && !count && !connected
  const ready = size.width > 0 && size.height > 0
  const dense = visible.notes.length > denseThreshold
  const placed = useMemo(
    () => (ready ? arrange(visible, frame, localTo, !!count) : []),
    [ready, visible, frame, localTo, count],
  )
  const nodes = useMemo(
    () =>
      placed.map((node) =>
        projectNode(
          drag?.id === node.note.id ? { ...node, point: drag.point } : node,
          frame,
          camera,
          node.note.id === selectedId,
        ),
      ),
    [placed, frame, camera, selectedId, drag],
  )
  const wires = useMemo(() => {
    if (!nodes.length) return []
    const byId = new Map(nodes.map((n) => [n.note.id, n]))
    return visible.edges.map((e) => {
      const from = byId.get(e.from)!
      const to = byId.get(e.to)!
      return { from, to, cross: from.note.home !== to.note.home, id: e.id }
    })
  }, [nodes, visible])
  const bridges = useMemo(() => wires.filter((w) => w.cross), [wires])
  const hot = nodes.some((n) => n.note.id === hover) ? hover : null
  const lit = useMemo(() => (hot ? neighbors(visible.edges, hot) : null), [hot, visible])
  const captions = useMemo(
    () =>
      placeLabels(
        nodes,
        size,
        frame,
        measure,
        options.labels !== false,
        hot,
        new Set(bridges.flatMap((w) => [w.from.note.id, w.to.note.id])),
      ),
    [nodes, size, frame, measure, options.labels, hot, bridges],
  )
  // Dense graphs keep one keyboard stop and materialize its destination
  // before moving focus. The other markers are still drawn and hit-tested.
  const focusId = dense && cursor && nodes.some((n) => n.note.id === cursor) ? cursor : active?.id
  const buttons = dense
    ? nodes.filter(
        ({ note, selected }) =>
          selected ||
          note.id === focusId ||
          note.id === hot ||
          note.id === drag?.id ||
          captions.has(note.id),
      )
    : nodes

  useLayoutEffect(() => {
    if (dense && cursor) cursorButton.current?.focus({ preventScroll: true })
  }, [dense, cursor])

  useLayoutEffect(() => {
    setCursor(null)
    if (dense && selected) setCamera(fitCamera)
  }, [dense, selected])

  useLayoutEffect(() => {
    const element = board.current!
    const resize = () => {
      const width = element.clientWidth
      const height = element.clientHeight
      setSize((previous) =>
        previous.width === width && previous.height === height ? previous : { width, height },
      )
      setCamera(fitCamera)
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(element)
    const ctx = document.createElement('canvas').getContext('2d')
    let mounted = true
    document.fonts.ready.then(() => {
      if (!ctx || !mounted) return
      const family = getComputedStyle(element).fontFamily
      const measure: Measure = (text, font, weight) => {
        ctx.font = weight + ' ' + font + 'px ' + family
        return ctx.measureText(text).width
      }
      setMeasure(() => measure)
    })
    return () => {
      mounted = false
      observer.disconnect()
    }
  }, [])

  // A search result or backlink can point beyond a temporary graph filter.
  useLayoutEffect(() => {
    if (selected && !filtered.notes.some((note) => note.id === selected)) {
      setFilters(allNotes)
      setCamera(fitCamera)
    }
  }, [selected, filtered])

  useLayoutEffect(() => {
    paint(
      canvas.current!,
      size,
      camera.zoom,
      wires,
      nodes,
      captions,
      hot,
      lit,
      options.tags !== false && !local,
    )
  }, [size, camera.zoom, wires, nodes, captions, hot, lit, options.tags, local])

  useEffect(() => {
    const element = board.current!
    const wheel = (event: WheelEvent) => {
      event.preventDefault()
      const dy =
        event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? size.height : 1)
      const factor = Math.exp(-Math.max(-120, Math.min(120, dy)) * 0.002)
      setCamera((current) => zoomAt(current, factor, frame.center, relative(element, event)))
    }
    element.addEventListener('wheel', wheel, { passive: false })
    return () => element.removeEventListener('wheel', wheel)
  }, [frame, size])

  useEffect(() => {
    if (!menu) return
    popup.current?.focus({ preventScroll: true })
    const outside = (event: Event) => {
      if (
        event.target instanceof Node &&
        !popup.current?.contains(event.target) &&
        !opener.current?.contains(event.target)
      )
        setMenu(null)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
    }
  }, [menu])

  function toggle(name: Menu, trigger: HTMLButtonElement) {
    opener.current = trigger
    setMenu(menu === name ? null : name)
  }
  function dismiss() {
    setMenu(null)
    opener.current?.focus({ preventScroll: true })
  }
  function inspect(id: string | null) {
    if (id && focusMode) onFocusMode?.(false)
    if (menu) dismiss()
    setCursor(null)
    setHover(null)
    setCamera(fitCamera)
    onSelect(id)
  }
  function changeFilters(next: Filters) {
    setCursor(null)
    setFilters(next)
    setCamera(fitCamera)
    if (selected && !filterGraph(scope, next).notes.some((n) => n.id === selected)) onSelect(null)
  }
  function changeMode(next: boolean) {
    setLocal(next)
    setCamera(fitCamera)
    if (next && active && !selected && !focusMode) onSelect(active.id)
  }
  function zoom(factor: number) {
    setCamera((current) => zoomAt(current, factor, frame.center))
  }

  function start(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return
    const target = (event.target as Element).closest<HTMLButtonElement>('[data-note]')
    const point = relative(event.currentTarget, event.nativeEvent)
    const held = pointers.current
    held.set(event.pointerId, point)
    const marker = target
      ? nodes.find((n) => n.note.id === target.dataset.note)
      : dense
        ? nearestMarker(nodes, point, event.pointerType === 'touch')
        : undefined
    pressed.current = marker?.note.id ?? null
    // A label may leave the viewport during a drag. Keep capture on the
    // persistent board instead of a temporary button in that case.
    const capture = dense ? event.currentTarget : (target ?? event.currentTarget)
    capture.setPointerCapture(event.pointerId)
    moved.current = held.size > 1
    gesture.current =
      held.size === 1
        ? {
            start: point,
            camera,
            node: editable ? marker : undefined,
          }
        : null
    setDrag(null)
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const held = pointers.current
    if (!held.has(event.pointerId)) {
      if (dense && !held.size && event.pointerType !== 'touch') {
        const target = (event.target as Element).closest<HTMLButtonElement>('[data-note]')
        const id =
          target?.dataset.note ??
          nearestMarker(nodes, relative(event.currentTarget, event.nativeEvent), false)?.note.id
        if ((id ?? null) !== hover) setHover(id ?? null)
      }
      return
    }
    const before = Array.from(held.values())
    const point = relative(event.currentTarget, event.nativeEvent)
    held.set(event.pointerId, point)
    if (held.size === 2) {
      const old = pinch(before)
      const next = pinch(Array.from(held.values()))
      setCamera((current) =>
        zoomAt(current, next.distance / old.distance, frame.center, old.center, next.center),
      )
      return
    }
    const action = gesture.current
    if (!action) return
    const x = point.x - action.start.x
    const y = point.y - action.start.y
    if (!moved.current && Math.hypot(x, y) < 5) return
    moved.current = true
    setHover(null)
    if (action.node && editable) {
      setDrag({
        id: action.node.note.id,
        point: movePoint(action.node.point, { x, y }, frame, action.camera.zoom),
      })
    } else {
      setCamera({ ...action.camera, x: action.camera.x + x, y: action.camera.y + y })
    }
  }

  function finish(event: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.delete(event.pointerId)) return
    const action = gesture.current
    if (event.type === 'pointerup' && moved.current && editable && action?.node) {
      // Use the final pointer location even when React batches the last move.
      const end = relative(event.currentTarget, event.nativeEvent)
      const delta = { x: end.x - action.start.x, y: end.y - action.start.y }
      const point = movePoint(action.node.point, delta, frame, action.camera.zoom)
      onMove(action.node.note.id, point.x, point.y)
    }
    gesture.current = null
    setDrag(null)
  }

  function shortcuts(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape' && (menu || focusMode)) {
      event.preventDefault()
      event.stopPropagation()
      if (menu) dismiss()
      else {
        onFocusMode?.(false)
        focusButton.current?.focus()
      }
    }
    if (
      menu ||
      !board.current?.contains(event.target as Node) ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey
    )
      return
    const delta = keys[event.key]
    const jump = dense && (event.key === 'Home' || event.key === 'End')
    if (event.key === '0') setCamera(fitCamera)
    else if (event.key === '+' || event.key === '=') zoom(1.2)
    else if (event.key === '-') zoom(1 / 1.2)
    else if (delta || jump) {
      const id = (event.target as HTMLElement).dataset.note
      const node = nodes.find((n) => n.note.id === id)
      if (node && editable && event.shiftKey && delta) {
        const next = movePoint(node.point, { x: delta.x * 10, y: delta.y * 10 }, frame, camera.zoom)
        onMove(node.note.id, next.x, next.y)
      } else if ((node || jump) && nodes.length) {
        const index = jump
          ? event.key === 'Home'
            ? 0
            : nodes.length - 1
          : (nodes.indexOf(node!) + delta.x + delta.y + nodes.length) % nodes.length
        if (dense) {
          const next = nodes[index].note.id
          if (next === focusId) cursorButton.current?.focus({ preventScroll: true })
          else setCursor(next)
        } else {
          board.current.querySelectorAll<HTMLButtonElement>('[data-note]')[index]?.focus({
            preventScroll: true,
          })
        }
      } else {
        setCamera({ ...camera, x: camera.x - delta.x * 32, y: camera.y - delta.y * 32 })
      }
    } else return
    event.preventDefault()
  }

  return (
    <section
      aria-label="Knowledge graph"
      className={styles.graph}
      onKeyDown={shortcuts}
      data-dots={options.dots !== false}
    >
      <div className={styles.top}>
        <div className={styles.segment} role="group" aria-label="Graph view">
          <button aria-pressed={!local} onClick={() => changeMode(false)}>
            <Globe size={16} />
            Global
          </button>
          <button aria-pressed={local} disabled={!active} onClick={() => changeMode(true)}>
            <Focus size={17} />
            Local
          </button>
        </div>
        <button
          className={styles.control}
          aria-label="Filters"
          title="Filter graph"
          aria-expanded={menu === 'filters'}
          onClick={(e) => toggle('filters', e.currentTarget)}
        >
          <ListFilter size={17} />
          <span className={styles.filterLabel}>Filters</span>
          {count > 0 && <span className={styles.count}>{count}</span>}
          <ChevronDown className={styles.chevron} size={14} />
        </button>
        <button
          className={styles.icon}
          aria-label="All notes list"
          title="View as a list"
          onClick={() => {
            if (focusMode) onFocusMode?.(false)
            onList()
          }}
        >
          <List size={18} />
        </button>
        {connected && (
          <button
            className={styles.bridges}
            aria-label={'Cross-links (' + bridges.length + ')'}
            title="Cross-links"
            aria-expanded={menu === 'bridges'}
            onClick={(e) => toggle('bridges', e.currentTarget)}
          >
            <Blend size={17} />
            <span className={styles.bridgeLabel}>Cross-links</span>
            <span className={styles.count}>{bridges.length}</span>
          </button>
        )}
      </div>
      <div className={styles.bottom}>
        <div className={styles.zoom}>
          <button
            aria-label="Zoom out"
            title="Zoom out"
            disabled={camera.zoom <= minZoom}
            onClick={() => zoom(1 / 1.2)}
          >
            <Minus size={17} />
          </button>
          <button
            aria-label="Reset zoom"
            title="Reset zoom"
            className={styles.percent}
            onClick={() => setCamera(fitCamera)}
          >
            {Math.round(camera.zoom * 100)}%
          </button>
          <button
            aria-label="Zoom in"
            title="Zoom in"
            disabled={camera.zoom >= maxZoom}
            onClick={() => zoom(1.2)}
          >
            <Plus size={17} />
          </button>
          <span className={styles.rule} />
          <button aria-label="Fit graph" title="Fit graph" onClick={() => setCamera(fitCamera)}>
            <Scan size={17} />
          </button>
          {onFocusMode && (
            <button
              ref={focusButton}
              aria-label={focusMode ? 'Exit solo focus' : 'Solo focus'}
              title={focusMode ? 'Exit solo focus' : 'Solo focus'}
              aria-pressed={focusMode}
              onClick={() => onFocusMode(!focusMode)}
            >
              {focusMode ? <Minimize size={16} /> : <Maximize size={16} />}
            </button>
          )}
        </div>
        <button
          className={styles.icon}
          aria-label="Graph display settings"
          title="Graph display settings"
          aria-expanded={menu === 'display'}
          onClick={(e) => toggle('display', e.currentTarget)}
        >
          <SlidersHorizontal size={17} />
        </button>
      </div>
      <div className={styles.stats} role="status">
        <span>
          <CircleDot size={14} />
          {visible.notes.length} {visible.notes.length === 1 ? 'node' : 'nodes'}
        </span>
        <span aria-hidden="true">·</span>
        <span>
          <GitFork size={14} />
          {visible.edges.length} {visible.edges.length === 1 ? 'connection' : 'connections'}
        </span>
      </div>
      {menu && (
        <div
          className={styles.popup}
          ref={popup}
          data-menu={menu}
          role="group"
          aria-label={
            menu === 'filters'
              ? 'Graph filters'
              : menu === 'display'
                ? 'Graph display'
                : 'Cross-links'
          }
          tabIndex={-1}
        >
          <div className={styles.popupHead}>
            {menu === 'filters'
              ? 'Graph filters'
              : menu === 'display'
                ? 'Graph display'
                : 'Cross-links'}
            <button onClick={dismiss} aria-label="Close">
              <X size={16} />
            </button>
          </div>
          {menu === 'filters' && (
            <>
              {scope.collections.map((c) => (
                <label key={c.id}>
                  <input
                    type="checkbox"
                    checked={!filters.excluded.includes(c.id)}
                    onChange={(e) =>
                      changeFilters({
                        ...filters,
                        excluded: e.target.checked
                          ? filters.excluded.filter((id) => id !== c.id)
                          : [...filters.excluded, c.id],
                      })
                    }
                  />
                  <span className={styles.dot} style={{ background: c.color }} />
                  {c.name}
                </label>
              ))}
              <label className={styles.starred}>
                <input
                  type="checkbox"
                  checked={filters.starred}
                  onChange={(e) => changeFilters({ ...filters, starred: e.target.checked })}
                />
                Starred only
              </label>
              <select
                aria-label="Filter by tag"
                value={filters.tag}
                onChange={(e) => changeFilters({ ...filters, tag: e.target.value })}
              >
                <option value="">All tags</option>
                {[...new Set(scope.notes.flatMap((n) => n.tags))].sort().map((tag) => (
                  <option value={tag} key={tag}>
                    #{tag}
                  </option>
                ))}
              </select>
              <button
                className={styles.clear}
                disabled={!count}
                onClick={() => changeFilters(allNotes)}
              >
                Clear filters
              </button>
            </>
          )}
          {menu === 'display' && (
            <>
              {displaySettings.map(([key, label]) => (
                <label key={key}>
                  <input
                    type="checkbox"
                    checked={options[key] !== false}
                    onChange={(e) => onOptions({ ...options, [key]: e.target.checked })}
                  />
                  {label}
                </label>
              ))}
              <p>Pan with the arrow keys. Press + or − to zoom, or 0 to fit the graph.</p>
              {editable && (
                <p>Drag a note to move it, or focus it and press Shift with an arrow key.</p>
              )}
            </>
          )}
          {menu === 'bridges' && (
            <>
              <p>
                {bridges.length
                  ? 'Dashed lines connect notes across workspaces.'
                  : 'No cross-links in this view.'}
              </p>
              {bridges.map(({ from, to, id }) => (
                <div className={styles.pair} key={id}>
                  <button onClick={() => inspect(from.note.id)}>
                    {from.note.title}
                    <small>{from.collection.name}</small>
                  </button>
                  <span aria-hidden="true">⟷</span>
                  <button onClick={() => inspect(to.note.id)}>
                    {to.note.title}
                    <small>{to.collection.name}</small>
                  </button>
                </div>
              ))}
            </>
          )}
        </div>
      )}
      <p id={hintId} className={styles.sr}>
        Arrow keys pan the graph. Use Tab to reach a note, arrow keys to browse notes and Enter to
        open one.
        {dense && ' Home and End jump to the first and last notes.'}
        {editable && ' Use Shift and an arrow key to move a note.'}
      </p>
      <div
        className={styles.board}
        data-dense={dense}
        data-hover={!!hot}
        ref={board}
        tabIndex={0}
        aria-label="Graph canvas"
        aria-describedby={hintId}
        role="group"
        onPointerDown={start}
        onPointerMove={move}
        onPointerLeave={() => {
          if (dense) setHover(null)
        }}
        onPointerUp={finish}
        onPointerCancel={finish}
        onLostPointerCapture={finish}
        onClickCapture={(event) => {
          if (moved.current && event.detail !== 0) {
            moved.current = false
            event.preventDefault()
            event.stopPropagation()
          }
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget && !moved.current) {
            const id = dense ? pressed.current : null
            if (!id || nodes.some((n) => n.note.id === id)) inspect(id)
          }
        }}
      >
        <canvas aria-hidden="true" ref={canvas} />
        {buttons.map((node) => {
          const { note, collection, radius, selected } = node
          const Icon = icons.get(collection.icon) ?? Folder
          const caption = captions.get(note.id)
          return (
            <button
              key={note.id}
              ref={dense && note.id === focusId ? cursorButton : undefined}
              className={styles.node}
              data-note={note.id}
              data-hot={note.id === hot}
              data-hub={node.hub}
              aria-label={'Open ' + note.title}
              title={note.title + ' · ' + collection.name}
              tabIndex={note.id === focusId ? 0 : -1}
              aria-pressed={selected}
              style={
                {
                  left: node.x,
                  top: node.y,
                  '--diameter': radius * 2 + 'px',
                  '--tone': collection.color,
                } as CSSProperties
              }
              data-muted={!!lit && !lit.has(note.id)}
              onPointerEnter={(e) => {
                if (e.pointerType !== 'touch' && !pointers.current.size) setHover(note.id)
              }}
              onPointerLeave={() => {
                if (!dense) setHover(null)
              }}
              onFocus={(e) => {
                if (!e.currentTarget.matches(':focus-visible')) return
                setHover(note.id)
                if (
                  Math.abs(node.x - frame.center.x) > frame.width / 2 ||
                  Math.abs(node.y - frame.center.y) > frame.height / 2
                ) {
                  setCamera({
                    ...camera,
                    x: camera.x + frame.center.x - node.x,
                    y: camera.y + frame.center.y - node.y,
                  })
                }
              }}
              onBlur={() => setHover(null)}
              onClick={() => inspect(note.id)}
            >
              <span className={styles.orb}>
                {(node.hub || selected) && (
                  <Icon size={Math.round(radius * 1.02)} strokeWidth={1.8} />
                )}
              </span>
              {caption && (
                <span
                  className={styles.caption}
                  style={{
                    left: 'calc(50% + ' + (caption.x - node.x) + 'px)',
                    top: 'calc(50% + ' + (caption.y - node.y) + 'px)',
                    width: caption.width,
                    fontSize: caption.font,
                    fontWeight: caption.weight,
                  }}
                >
                  {note.title}
                </span>
              )}
            </button>
          )
        })}
      </div>
      {!visible.notes.length && !menu && (
        <div className={styles.empty}>
          No matching notes
          <button className={styles.control} onClick={() => changeFilters(allNotes)}>
            Clear filters
          </button>
        </div>
      )}
    </section>
  )
}
