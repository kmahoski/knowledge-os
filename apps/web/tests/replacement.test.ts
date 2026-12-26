import assert from 'node:assert/strict'
import { test } from 'node:test'
import math from '../../../fixtures/math-only-view-v2.json'
import personal from '../../../fixtures/personal-only-v1.json'
import { blank, project } from '../lib/core'
import { preview, validate } from '../lib/interchange'
import { replacementImpact } from '../lib/replacement'
import type { Note } from '../lib/types'
import { syntheticLibrary } from './library-fixture'

const none = { added: 0, changed: 0, removed: 0 }
const oneChange = { ...none, changed: 1 }
const unchanged = { notes: none, edges: none, collections: none, settings: [] }

test('repeated imports, generation and record key order have no impact', () => {
  const before = preview(math, blank()).library
  const after = preview(math, before).library
  assert.deepEqual(replacementImpact(before, after), unchanged)
  function reorder<T extends object>(row: T) {
    return Object.fromEntries(Object.entries(row).reverse()) as T
  }
  const rearranged = validate({
    ...after,
    notes: after.notes.map(reorder).reverse(),
    edges: after.edges.map(reorder).reverse(),
    collections: after.collections.map(reorder),
    generation: after.generation + 1,
    options: reorder({ ...after.options, connected: reorder(after.options.connected) }),
    recent: reorder(after.recent),
  })
  assert.deepEqual(replacementImpact(before, rearranged), unchanged)
})

test('changed settings appear once in display order without identifiers or values', () => {
  const before = preview(math, blank()).library
  const after = validate({
    ...before,
    collections: [...before.collections].reverse(),
    view: 'personal',
    included: ['ml'],
    examples: false,
    options: { ...before.options, connected: { labels: false }, domain: { tags: false } },
    recent: { ...before.recent, connected: ['mira'] },
    dismissed: ['mira:sound'],
  })
  assert.deepEqual(replacementImpact(before, after), {
    ...unchanged,
    settings: ['view', 'included', 'examples', 'options', 'recent', 'dismissed', 'order'],
  })
})

test('subject and dismissal order are immaterial but recent visits retain their order per view', () => {
  const before = syntheticLibrary(10)
  before.included = ['ml', 'math']
  before.dismissed = ['entry-3:mira', 'entry-4:museum']
  before.recent.connected = ['mira', 'museum']
  validate(before)
  const after = structuredClone(before)
  after.included.reverse()
  after.dismissed.reverse()
  assert.deepEqual(replacementImpact(before, validate(after)), unchanged)
  after.recent.connected.reverse()
  assert.deepEqual(replacementImpact(before, validate(after)), {
    ...unchanged,
    settings: ['recent'],
  })
  after.recent.connected.reverse()
  after.dismissed[0] = 'entry-5:museum'
  assert.deepEqual(replacementImpact(before, validate(after)), {
    ...unchanged,
    settings: ['dismissed'],
  })
})

test('collection edits compare stable IDs and only relative order among retained collections', () => {
  const before = blank()
  const after = structuredClone(before)
  const [removed] = after.collections.splice(2, 1)
  after.collections.unshift({ ...removed, id: 'new-collection' })
  after.collections[1].icon = 'Folder'
  after.collections[1].color = '#001122'
  const collections = { added: 1, changed: 1, removed: 1 }
  assert.deepEqual(replacementImpact(before, validate(after)), { ...unchanged, collections })
  after.collections.reverse()
  assert.deepEqual(replacementImpact(before, validate(after)), {
    ...unchanged,
    collections,
    settings: ['order'],
  })
})

test('one changed note counts once, including edited text, ownership, dates, geometry and tag order', () => {
  const before = syntheticLibrary(5)
  Object.assign(before.notes[1], { tags: ['gallery', 'quiet'], x: 100, y: 45, rank: 1, size: 18 })
  validate(before)
  const patches: Partial<Note>[] = [
    { title: 'Gallery' },
    { body: 'New text' },
    { c: 'life' },
    { home: 'domain', c: 'math' },
    { tags: ['quiet', 'gallery'] },
    { tags: ['gallery'] },
    { star: false },
    { date: '2018-04-13' },
    { created: '2019-01-01T00:00:00Z' },
    { updated: '2026-01-02T00:00:00Z' },
    { x: 101 },
    { y: 46 },
    { rank: 2 },
    { size: 20 },
    { example: true },
    { trashed: true },
    { title: 'New title', body: 'New prose', date: '2018-03-01', tags: [] },
  ]
  for (const patch of patches) {
    const after = structuredClone(before)
    Object.assign(after.notes[1], patch)
    assert.deepEqual(replacementImpact(before, validate(after)), { ...unchanged, notes: oneChange })
  }
  const withoutDate = structuredClone(before)
  delete withoutDate.notes[1].date
  assert.deepEqual(replacementImpact(before, validate(withoutDate)), {
    ...unchanged,
    notes: oneChange,
  })
})

test('scoped v1 counts only changes in the merged result and preserves other workspaces', () => {
  const before = preview(math, blank()).library
  before.notes.find((n) => n.id === 'mira')!.body = 'An earlier personal edit'
  before.notes.find((n) => n.id === 'ml')!.body = 'An unrelated excluded edit'
  const after = preview(personal, before).library
  const baseline = structuredClone(before)
  const merged = structuredClone(after)
  assert.deepEqual(replacementImpact(before, after), {
    ...unchanged,
    notes: oneChange,
    settings: ['view', 'order'],
  })
  assert.deepEqual(before, baseline)
  assert.deepEqual(after, merged)
  assert.deepEqual(replacementImpact(after, preview(personal, after).library), unchanged)
})

test('edge direction changes count by stable ID and replacing an ID counts a removal and addition', () => {
  const before = syntheticLibrary(6)
  const after = structuredClone(before)
  const edge = after.edges[0]
  after.edges[0] = { id: edge.id, from: edge.to, to: edge.from }
  after.edges[1].id = 'new-id'
  assert.deepEqual(replacementImpact(before, validate(after)), {
    ...unchanged,
    edges: { added: 1, changed: 1, removed: 1 },
  })
})

test('a full replacement counts excluded notes and links but reveals only totals at scale', () => {
  const before = validate(syntheticLibrary(5000))
  assert.equal(project(before).notes.length, 5000)
  const after = structuredClone(before)
  after.notes[1].trashed = true
  after.notes.at(-1)!.body = 'Changed outside the visible workspace'
  after.notes[4999].id = 'replacement'
  after.edges[4998].from = 'replacement'
  after.edges.pop()
  assert.deepEqual(replacementImpact(before, validate(after)), {
    ...unchanged,
    notes: { added: 1, changed: 2, removed: 1 },
    edges: { added: 0, changed: 1, removed: 1 },
  })
  assert.deepEqual(replacementImpact(before, blank()), {
    ...unchanged,
    notes: { ...none, removed: 5001 },
    edges: { ...none, removed: 5000 },
    settings: ['view', 'included'],
  })
})

test('renaming excluded Mathematics, selecting it and toggling labels leave all 5,001 records intact', () => {
  const before = validate(syntheticLibrary(5000))
  const replacement = structuredClone(before)
  replacement.collections.find((c) => c.id === 'math')!.name = 'Geometry'
  replacement.included.push('math')
  replacement.options.connected.labels = !before.options.connected.labels
  const after = preview(replacement, before).library
  assert.equal(project(before).notes.length, 5000)
  assert.equal(project(after).notes.length, 5001)
  assert.deepEqual(replacementImpact(before, after), {
    ...unchanged,
    collections: oneChange,
    settings: ['included', 'options'],
  })
  const repeat = preview(structuredClone(replacement), after).library
  assert.deepEqual(replacementImpact(after, repeat), unchanged)
})
