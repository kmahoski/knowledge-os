import assert from 'node:assert/strict'
import { test } from 'node:test'
import { metadata, project, search, upsert } from '../lib/core'
import { scopedExport, validate } from '../lib/interchange'
import { neighbors } from '../lib/links'
import { syntheticLibrary } from './library-fixture'

test('a 5,000-note scope keeps its last note and reconnects a hidden subject after editing', () => {
  const db = validate(syntheticLibrary(5000))
  const scope = project(db)
  assert.equal(scope.notes.length, 5000)
  assert.equal(scope.edges.length, 4999)
  assert.equal(search(scope, 'Field note 4999')[0]?.id, 'entry-4999')
  assert.equal(metadata(scope).tags.has('excluded-math'), false)
  assert.equal(
    scopedExport(scope).notes.some((n) => n.id === 'hidden-math'),
    false,
  )
  const matches = search(scope, 'Museum Visit 2018')
  assert.deepEqual(
    matches.map((n) => n.id),
    ['museum'],
  )
  const visit = matches[0]
  const linked = neighbors(scope, visit.id)
  assert.deepEqual(linked, new Set(['mira', 'entry-2']))
  const edited = upsert(db, { ...visit, body: 'The gallery had a new exhibit.' }, [...linked])
  const restored = project(validate({ ...edited, included: [...edited.included, 'math'] }))
  assert.equal(restored.notes.length, 5001)
  assert.equal(restored.edges.length, 5000)
  assert.deepEqual(
    search(restored, 'Museum Visit 2018').map((n) => n.id),
    ['museum', 'hidden-math'],
  )
  assert.deepEqual(neighbors(restored, visit.id), new Set([...linked, 'hidden-math']))
  assert.equal(search(restored, 'new exhibit')[0]?.date, '2018-04-12')
  assert.ok(restored.edges.every((edge, i) => edge.id === db.edges[i].id))
})
