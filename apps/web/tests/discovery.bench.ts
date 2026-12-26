import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import { suggestionPage } from '../lib/core'
import { syntheticLibrary } from './library-fixture'

const samples = 3
const pageSize = 20

function median(ms: number[]) {
  return ms.sort((a, b) => a - b)[Math.floor(samples / 2)].toFixed(2)
}

// One broad tag, overlapping groups of ten, and common neighbors along a
// chain. The best unlinked pairs are two hops apart within a single group.
function measure(count: number) {
  const db = syntheticLibrary(count)
  db.notes.forEach((n, i) => {
    n.tags = ['all', 'batch-' + Math.floor(i / 10)]
  })
  db.dismissed = ['entry-2:mira']
  const first: number[] = []
  const next: number[] = []
  const previous: number[] = []

  for (let trial = 0; trial <= samples; trial++) {
    const start = performance.now()
    const a = suggestionPage(db, db.dismissed, undefined, pageSize)
    const afterFirst = performance.now()
    const b = suggestionPage(db, db.dismissed, a.next, pageSize)
    const afterNext = performance.now()
    const back = suggestionPage(db, db.dismissed, b.previous, pageSize)
    const end = performance.now()
    assert.ok(a.next && b.previous)
    assert.deepEqual(back, a)
    const rows = [...a.items, ...b.items]
    assert.equal(new Set(rows.map((row) => row.id)).size, 2 * pageSize)
    assert.equal(rows[0].id, 'entry-3:museum')
    assert.ok(
      rows.every((row) => row.reason.split(' · ').length === 3 && !row.id.includes('hidden-math')),
    )
    if (trial) {
      first.push(afterFirst - start)
      next.push(afterNext - afterFirst)
      previous.push(end - afterNext)
    }
  }
  return [count, pageSize, samples, median(first), median(next), median(previous)]
}

console.log('visible_notes,page_size,samples,first_ms,next_ms,previous_ms')
for (const count of [100, 1000, 5000]) console.log(measure(count).join(','))
