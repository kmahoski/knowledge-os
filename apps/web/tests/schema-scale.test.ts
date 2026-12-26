import assert from 'node:assert/strict'
import { test } from 'node:test'
import { project } from '../lib/core'
import { note, validate } from '../lib/schema'
import { syntheticLibrary } from './library-fixture'

test('event dates and timestamp prefixes use the same Gregorian calendar', () => {
  const base = syntheticLibrary(2).notes[1]
  for (const date of [
    '0000-02-29',
    '0001-01-01',
    '0096-02-29',
    '0400-02-29',
    '1900-02-28',
    '2000-02-29',
    '2024-02-29',
    '2026-04-30',
    '2400-02-29',
    '9999-12-31',
  ]) {
    const entry = { ...base, date, created: date + 'T00:00:00', updated: date + 'T23:59:59.999Z' }
    assert.equal(note(entry), entry)
  }
  for (const date of [
    '0100-02-29',
    '1900-02-29',
    '2100-02-29',
    '2024-02-30',
    '2026-02-29',
    '2026-04-31',
    '2026-06-31',
    '2026-09-31',
    '2026-11-31',
    '2026-00-01',
    '2026-13-01',
    '2026-01-00',
    '2026-12-32',
    '2026-1-01',
    '2026-01-01 ',
    '2026-01-01\n',
    '2026-01-01Z',
    '2026-01-01T12:00:00Z',
    '',
  ]) {
    assert.throws(() => note({ ...base, date }), /calendar/)
    assert.throws(() => note({ ...base, updated: date + 'T00:00:00Z' }), /calendar/)
  }
})

test('legacy local times, UTC and signed offsets require valid clocks and precision', () => {
  const base = syntheticLibrary(2).notes[1]
  for (const time of [
    '00:00:00',
    '01:02:03.1',
    '09:01:01.01Z',
    '23:59:59.001Z',
    '21:30:17+05:45',
    '00:00:00.99-07:30',
    '23:59:59+23:59',
    '00:00:00-00:00',
  ]) {
    const created = '2020-02-29T' + time
    assert.equal(note({ ...base, created, updated: created }).updated, created)
  }
  for (const time of [
    '24:00:00Z',
    '23:60:00Z',
    '23:59:60',
    '9:07:58',
    '00:00',
    '00:00:00.',
    '00:00:00.0000Z',
    '00:00:00+24:00',
    '00:00:00-01:60',
    '00:00:00+0000',
    '00:00:00Z+03:00',
    '00:00:00z',
    '00:00:00Z\n',
  ]) {
    const invalid = '2020-02-29T' + time
    assert.throws(() => note({ ...base, created: invalid }), /timestamp/)
    assert.throws(() => note({ ...base, updated: invalid }), /timestamp/)
    assert.throws(() => note({ ...base, created: invalid, updated: invalid }), /timestamp/)
  }
})

test('note and library guards reject unsupported fields, invalid tags, geometry and membership', () => {
  const db = syntheticLibrary(5)
  const base = db.notes[0]
  for (const fields of [
    { id: 'mira:other' },
    { id: 'constructor' },
    { id: 'n'.repeat(129) },
    { title: '\t' },
    { tags: null },
    { tags: ['a', ' '] },
    { tags: [3] },
    { tags: ['x'.repeat(1025)] },
    { tags: new Array(1) },
    { star: 1 },
    { example: 0 },
    { trashed: 'false' },
    { x: 1 },
    { y: 1 },
    { x: NaN, y: 0 },
    { x: 0, y: Infinity },
    { x: -1000001, y: 1 },
    { rank: 0 },
    { size: 257 },
    { rank: '1' },
    { size: null },
    { unexpected: true },
    { ['__proto__']: null },
    { constructor: 'unexpected' },
  ])
    assert.throws(() => note({ ...base, ...fields }))
  assert.throws(() => note(Object.create(base)))
  for (const fields of [
    { notes: [...db.notes, base] },
    { collections: [...db.collections, db.collections[0]] },
    { notes: [{ ...base, home: 'domain' }, ...db.notes.slice(1)] },
    { included: ['ml', 'ml'] },
    { included: ['people'] },
    { recent: { ...db.recent, personal: ['hidden-math'] } },
    { recent: { ...db.recent, connected: new Array(1) } },
    { dismissed: new Array(1) },
    { dismissed: ['mira:museum:entry-2'] },
  ])
    assert.throws(() => validate({ ...db, ...fields }))
})

test('connection IDs are unique and both directions of an existing pair are unavailable', () => {
  const db = syntheticLibrary(5)
  const valid = { id: 'more', from: 'mira', to: 'entry-4' }
  const withEdge = (overrides: object) => ({
    ...db,
    edges: [...db.edges, { ...valid, ...overrides }],
  })
  assert.equal(validate(withEdge({})).edges.length, db.edges.length + 1)
  for (const patch of [
    { id: db.edges[0].id },
    { id: '' },
    { id: 'x'.repeat(261) },
    { id: 1 },
    { from: 'unknown' },
    { to: 'unknown' },
    { to: 'mira' },
    { from: null },
    { to: {} },
    { from: 'museum', to: 'mira' },
    { from: 'mira', to: 'museum' },
    { unknown: true },
  ])
    assert.throws(() => validate(withEdge(patch)))
})

test('all 5,001 stored notes and links are rechecked, including excluded Mathematics', () => {
  const db = syntheticLibrary(5000)
  const scope = project(validate(db))
  assert.equal(scope.notes.length, 5000)
  assert.equal(scope.edges.length, 4999)
  assert.ok(scope.edges.some((e) => e.from === 'museum' && e.to === 'mira'))
  assert.ok(!scope.notes.some((n) => n.id === 'hidden-math'))
  const hidden = db.notes.at(-1)!
  const edge = db.edges.at(-1)!
  hidden.tags.push(' ')
  assert.throws(() => validate(db), /tags/)
  hidden.tags.pop()
  edge.to = 'missing'
  assert.throws(() => validate(db), /endpoint/)
  edge.to = hidden.id
  assert.equal(validate(db), db)
  const restored = project(validate({ ...db, included: [...db.included, 'math'] }))
  assert.equal(restored.notes.length, 5001)
  assert.equal(restored.edges.length, 5000)
  assert.ok(restored.edges.some((e) => e.from === 'museum' && e.to === 'hidden-math'))
  assert.equal(restored.notes.find((n) => n.id === 'museum')?.date, '2018-04-12')
})
