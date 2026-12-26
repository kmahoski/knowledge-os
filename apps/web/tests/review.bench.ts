import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { performance } from 'node:perf_hooks'
import { isDeepStrictEqual } from 'node:util'
import { project } from '../lib/core'
import { preview, validate } from '../lib/interchange'
import { replacementImpact } from '../lib/replacement'
import { syntheticLibrary } from './library-fixture'

const samples = 5
const none = { added: 0, changed: 0, removed: 0 }

function median(times: number[]) {
  assert.equal(times.length, samples)
  return times.sort((a, b) => a - b)[Math.floor(samples / 2)].toFixed(2)
}

function review(count: number, extraBytes = 0) {
  const db = syntheticLibrary(count)
  const line = ' A longer synthetic gallery observation.'
  const padding = line.repeat(Math.ceil(extraBytes / line.length)).slice(0, extraBytes)
  for (const note of db.notes) note.body += padding
  validate(db)
  const baseline = structuredClone(db)
  const backup = structuredClone(db)
  const mira = backup.notes.find((n) => n.id === 'mira')!
  mira.home = 'domain'
  mira.c = 'ml'
  mira.body += ' Shared a gallery classification project.'
  backup.notes.find((n) => n.id === 'museum')!.body += ' I remember the courtyard.'
  backup.collections.find((c) => c.id === 'math')!.name = 'Geometry'
  backup.options.connected.labels = !backup.options.connected.labels
  const json = JSON.stringify(backup)
  const parseTimes: number[] = []
  const previewTimes: number[] = []
  const impactTimes: number[] = []
  let changes: number[] = []
  const expected = {
    notes: { ...none, changed: 2 },
    edges: none,
    collections: { ...none, changed: 1 },
    settings: ['options'],
  }

  // The first trial warms all three steps. Serialization, scope checks and
  // replay are deliberately outside the measurements.
  for (let trial = 0; trial <= samples; trial++) {
    const start = performance.now()
    const input: unknown = JSON.parse(json)
    const parsed = performance.now()
    const { library } = preview(input, db)
    const reviewed = performance.now()
    const impact = replacementImpact(db, library)
    const compared = performance.now()

    assert.deepEqual(impact, expected)
    changes = [
      impact.notes.changed,
      impact.edges.changed,
      impact.collections.changed,
      impact.settings.length,
    ]
    const visible = project(library)
    assert.equal(visible.notes.length, count)
    assert.ok(visible.edges.some((e) => e.from === 'museum' && e.to === 'mira'))
    assert.ok(!visible.notes.some((n) => n.id === 'hidden-math'))
    assert.ok(!visible.edges.some((e) => e.id === 'hidden-link'))
    assert.ok(library.notes.some((n) => n.id === 'hidden-math' && n.c === 'math'))
    assert.ok(
      library.edges.some(
        (e) => e.id === 'hidden-link' && e.from === 'museum' && e.to === 'hidden-math',
      ),
    )
    const repeat = preview(JSON.parse(json), library)
    assert.deepEqual(replacementImpact(library, repeat.library), {
      notes: none,
      edges: none,
      collections: none,
      settings: [],
    })
    assert.ok(isDeepStrictEqual(db, baseline), 'The working library changed during review')
    assert.ok(isDeepStrictEqual(input, backup), 'The backup changed during review')
    assert.ok(isDeepStrictEqual(library, backup), 'The reviewed library differs from its backup')

    if (trial) {
      parseTimes.push(parsed - start)
      previewTimes.push(reviewed - parsed)
      impactTimes.push(compared - reviewed)
    }
  }

  return [
    count,
    db.notes.length,
    db.edges.length,
    extraBytes,
    Buffer.byteLength(json),
    samples,
    ...changes,
    median(parseTimes),
    median(previewTimes),
    median(impactTimes),
  ]
}

console.log(
  'visible_notes,stored_notes,stored_edges,extra_body_bytes_per_note,json_bytes,samples,' +
    'changed_notes,changed_edges,changed_collections,changed_settings,parse_ms,preview_ms,impact_ms',
)
for (const [count, padding] of [
  [1000, 0],
  [5000, 0],
  [5000, 2048],
]) {
  console.log(review(count, padding).join(','))
}
