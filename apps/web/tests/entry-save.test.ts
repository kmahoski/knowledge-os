import 'fake-indexeddb/auto'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { IDBFactory } from 'fake-indexeddb'
import { blank, project, search } from '../lib/core'
import { storageName } from '../lib/identity'
import { commit, commitEntry, Conflict, load, priorImport, rememberVisit } from '../lib/storage'
import type { Library, Note } from '../lib/types'
import { syntheticLibrary } from './library-fixture'

const neighbors = ['mira', 'entry-2'] // Outgoing and incoming visible links of Museum Visit.

async function seed(count: number) {
  return commit((await load()).generation, syntheticLibrary(count), { kind: 'import' })
}

function read<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function raw(key: string): Promise<unknown> {
  assert.ok(indexedDB instanceof IDBFactory)
  const db = await read(indexedDB.open(storageName))
  try {
    return await read(db.transaction('records').objectStore('records').get(key))
  } finally {
    db.close()
  }
}

test('entry saves use the live scope and snapshot only the draft, links and active recents', async () => {
  const db = await seed(12)
  const forged = {
    ...db,
    included: ['ml', 'math'],
    notes: [],
    edges: [],
    recent: { ...db.recent, personal: ['mira'], connected: ['entry-2', 'museum', 'mira'] },
  }
  const visit = db.notes[1]
  await assert.rejects(commitEntry(forged, { ...db.notes.at(-1)!, body: 'Excluded' }, []))
  await assert.rejects(commitEntry(forged, visit, [...neighbors, 'hidden-math']))
  await assert.rejects(commitEntry(forged, { ...visit, home: 'domain', c: 'ml' }, neighbors))
  await assert.rejects(commitEntry(forged, { ...visit, date: '2018-02-30' }, neighbors))
  await assert.rejects(commitEntry({ ...db, view: 'domain' }, visit, neighbors))
  assert.deepEqual(await load(), db)

  const draft = { ...visit, body: 'Gallery visit', tags: ['art'] }
  const linked = [...neighbors]
  const pending = commitEntry(forged, draft, linked)
  draft.body = 'Later changes'
  draft.tags.push('later')
  linked.pop()
  forged.recent.connected.reverse()
  const saved = await pending
  assert.deepEqual(saved, {
    ...db,
    generation: db.generation + 1,
    notes: db.notes.map((n) =>
      n.id === visit.id ? { ...visit, body: 'Gallery visit', tags: ['art'] } : n,
    ),
    recent: { ...db.recent, connected: ['museum', 'entry-2', 'mira'] },
  })
  assert.deepEqual(await load(), saved)
})

test('stale writers and failed link replacements preserve the committed edit and navigation', async () => {
  const db = await seed(150)
  const first = await commitEntry(db, { ...db.notes[1], body: 'New visit' }, neighbors)
  await assert.rejects(commitEntry(db, db.notes[1], neighbors), Conflict)
  const current = { ...first, recent: { ...first.recent, connected: ['mira', 'museum'] } }
  await rememberVisit(current)
  const replace = () => commitEntry(current, current.notes[1], ['mira', 'entry-3'])
  const put = IDBObjectStore.prototype.put
  try {
    IDBObjectStore.prototype.put = function (value: unknown, key?: IDBValidKey) {
      if (key === 'live') throw new DOMException('Interrupted save', 'QuotaExceededError')
      return put.call(this, value, key)
    }
    await assert.rejects(replace(), { name: 'QuotaExceededError' })
  } finally {
    IDBObjectStore.prototype.put = put
  }
  assert.deepEqual(await load(), current)
  const saved = await replace()
  assert.deepEqual(saved.recent.connected, ['museum', 'mira'])
  assert.deepEqual(
    saved.edges.slice(0, -1),
    db.edges.filter((e) => e.id !== 'chain-2'),
  )
  const last = saved.edges.at(-1)!
  assert.deepEqual([last.from, last.to], ['museum', 'entry-3'])
  assert.equal(await raw('edit-base'), undefined)
  assert.deepEqual(await load(), saved)
})

test('undoing an import restores an entry added after the original import', async () => {
  const db = await seed(12)
  const draft = { ...db.notes[1], id: 'concert', title: 'Concert' }
  const saved = await commitEntry(db, draft, ['mira'])
  assert.deepEqual(saved.notes.at(-1), draft)
  const replacement = await commit(saved.generation, blank(), { kind: 'import' })
  const checkpoint = await priorImport()
  assert.deepEqual(checkpoint, saved)
  await commit(replacement.generation, checkpoint!, { kind: 'undo-import' })
  assert.deepEqual(await load(), { ...saved, generation: replacement.generation + 1 })
})

test('5,000 visible entries coalesce a repeat edit without cloning the library in app code', async () => {
  const db = await seed(5000)
  const first = await commitEntry(db, { ...db.notes[1], body: 'First visit' }, neighbors)
  const clone = globalThis.structuredClone
  let wholeCopies = 0
  let saved: Library
  try {
    // IndexedDB still clones its own storage envelopes when reading the baseline.
    globalThis.structuredClone = (value, options) => {
      if (value && typeof value === 'object' && 'notes' in value && 'edges' in value) wholeCopies++
      return clone(value, options)
    }
    saved = await commitEntry(first, { ...first.notes[1], body: 'Second visit' }, neighbors)
  } finally {
    globalThis.structuredClone = clone
  }
  assert.equal(wholeCopies, 0)
  const delta = (await raw('live')) as { format: string; notes: Note[] }
  assert.equal(delta.format, 'note-edits-v1')
  assert.deepEqual(delta.notes, [saved.notes[1]])
  const reopened = await load()
  assert.equal(reopened.notes[1].body, 'Second visit')
  assert.deepEqual(reopened.edges, db.edges)
  assert.deepEqual(reopened.notes.at(-1), db.notes.at(-1))
  const visible = project(reopened)
  assert.equal(visible.notes.length, 5000)
  assert.deepEqual(
    search(visible, 'Museum Visit 2018').map((n) => n.id),
    ['museum'],
  )
  const revealed = project({ ...reopened, included: ['ml', 'math'] })
  assert.deepEqual(
    search(revealed, 'Geometry').map((n) => n.id),
    ['hidden-math'],
  )
  assert.ok(revealed.edges.some((e) => e.id === 'hidden-link'))
})
