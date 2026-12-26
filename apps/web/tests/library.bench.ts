import 'fake-indexeddb/auto'
import { forceCloseDatabase } from 'fake-indexeddb'
import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import { project, search, upsert } from '../lib/core'
import { arrange, fitCamera, frameFor, placeLabels, projectNode } from '../lib/geometry'
import { neighbors } from '../lib/links'
import { commit, commitEntry, load } from '../lib/storage'
import { captureEntry } from '../lib/entry-save'
import { validate } from '../lib/schema'
import type { Projection } from '../lib/types'
import { syntheticLibrary } from './library-fixture'

const samples = 3
const viewport = { width: 1280, height: 720 }
const measure = (title: string, font: number) => title.length * font * 0.55

// Capture the actual handle opened by the app. Drop it outside the stopwatch
// to include reopening IndexedDB in each load, even when storage caches it.
let connection: IDBDatabase
const open = indexedDB.open.bind(indexedDB)
indexedDB.open = (name, version) => {
  const request = open(name, version)
  request.addEventListener('success', () => {
    connection = request.result
  })
  return request
}

async function closeConnection() {
  const closed = new Promise<void>((resolve) =>
    connection.addEventListener('close', () => resolve(), { once: true }),
  )
  // fake-indexeddb 6 declares the constructor here but accepts the instance.
  const close = forceCloseDatabase as unknown as (db: IDBDatabase) => void
  close(connection)
  await closed
}

function layout(scope: Projection) {
  const frame = frameFor(viewport)
  const owners = new Map(scope.notes.map((n) => [n.id, n.home]))
  const bridges = new Set<string>()
  for (const { from, to } of scope.edges) {
    if (owners.get(from) === owners.get(to)) continue
    bridges.add(from)
    bridges.add(to)
  }
  const nodes = arrange(scope, frame, null, false).map((node) =>
    projectNode(node, frame, fitCamera, node.note.id === 'museum'),
  )
  const labels = placeLabels(nodes, viewport, frame, measure, true, null, bridges)
  return { nodes, labels }
}

function median(times: number[]) {
  assert.equal(times.length, samples)
  return times.sort((a, b) => a - b)[Math.floor(samples / 2)].toFixed(2)
}

async function run(count: number) {
  const fixture = syntheticLibrary(count)
  const read: number[] = [],
    clone: number[] = [],
    validation: number[] = [],
    capture: number[] = [],
    first: number[] = [],
    whole: number[] = [],
    structural: number[] = [],
    edit: number[] = [],
    find: number[] = [],
    graph: number[] = []
  let captions = 0
  // One warm-up per size. Correctness checks and post-commit reads are untimed.
  for (let i = 0; i <= samples; i++) {
    // Begin each trial with no pending note edits, so the cost of the first
    // baseline and the steady-state edit can be compared independently.
    await commit((await load()).generation, fixture, { kind: 'import' })
    await closeConnection()
    const begin = performance.now()
    const db = await load()
    const loaded = performance.now()
    const scope = project(db)
    const matches = search(scope, 'Museum Visit 2018')
    const found = performance.now()
    const { nodes, labels } = layout(scope)
    const arranged = performance.now()
    assert.deepEqual(
      matches.map((n) => n.id),
      ['museum'],
    )
    assert.equal(scope.notes.length, count)
    assert.equal(scope.edges.length, count - 1)
    assert.equal(nodes.length, count)
    assert.ok(nodes.every((n) => n.note.id !== 'hidden-math' && Number.isFinite(n.x + n.y)))
    assert.ok(labels.has('museum') && !labels.has('hidden-math'))
    captions = labels.size
    const visit = matches[0]
    const linked = [...neighbors(scope, visit.id)]
    assert.ok(linked.includes('mira') && !linked.includes('hidden-math'))
    const body = 'A gallery visit with [[Mira]]. Observation ' + i
    const updated = new Date(Date.UTC(2026, 0, 2, 12, i)).toISOString()
    const note = { ...visit, body, updated }
    const before = performance.now()
    const candidate = structuredClone(db)
    const copied = performance.now()
    validate(candidate)
    const checked = performance.now()
    captureEntry(db, note, linked)
    const captured = performance.now()
    const initial = await commitEntry(db, { ...note, body: body + ' first' }, linked)
    const established = performance.now()
    await commitEntry(initial, note, linked)
    const committed = performance.now()
    const result = await load()
    assert.equal(result.generation, db.generation + 2)
    assert.ok(
      result.notes.some((n) => n.id === 'museum' && n.body === body && n.date === '2018-04-12'),
    )
    assert.deepEqual(result.edges, fixture.edges)
    assert.deepEqual(
      result.notes.find((n) => n.id === 'hidden-math'),
      fixture.notes.at(-1),
    )
    assert.equal(project(result).notes.length, count)
    // Control: the original full-library API still validates an independently
    // supplied library. An added visible link exercises the checkpoint path.
    const changed = { ...note, body: body + ' full' }
    const start = performance.now()
    const saved = await commit(result.generation, upsert(result, changed, linked))
    const full = performance.now()
    const expanded = await commitEntry(saved, changed, [...linked, 'entry-3'])
    const finish = performance.now()
    assert.deepEqual(await load(), expanded)
    assert.deepEqual(expanded.edges.slice(0, -1), fixture.edges)
    assert.equal(project(expanded).edges.length, count)
    if (i) {
      read.push(loaded - begin)
      clone.push(copied - before)
      validation.push(checked - copied)
      capture.push(captured - checked)
      first.push(established - captured)
      edit.push(committed - established)
      whole.push(full - start)
      structural.push(finish - full)
      find.push(found - loaded)
      graph.push(arranged - found)
    }
  }
  return [
    count,
    count - 1,
    captions,
    samples,
    median(read),
    median(clone),
    median(validation),
    median(capture),
    median(first),
    median(edit),
    median(whole),
    median(structural),
    median(find),
    median(graph),
  ]
}

async function main() {
  console.log(
    'visible_notes,visible_links,labels,samples,open_load_ms,full_clone_ms,full_validate_ms,capture_ms,first_edit_ms,repeat_edit_ms,whole_edit_ms,add_link_ms,scope_search_ms,layout_labels_ms',
  )
  for (const count of [100, 1000, 5000]) console.log((await run(count)).join(','))
}
void main()
