import 'fake-indexeddb/auto'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { commit, Conflict, load, priorImport, recover } from '../lib/storage'
import { blank, project, setTrash, upsert } from '../lib/core'
import { storageName } from '../lib/identity'
import type { Note } from '../lib/types'

const timestamp = '2026-12-23T12:00:00Z'
export const person: Note = {
  id: 'mira-test',
  c: 'people',
  home: 'personal',
  title: 'Mira',
  body: '',
  tags: [],
  star: false,
  created: timestamp,
  updated: timestamp,
}
export const memory: Note = {
  ...person,
  id: 'visit-test',
  title: 'Museum Visit',
  c: 'memories',
  date: '2018-04-12',
  body: 'I went with [[Mira]].',
}
test('a clean load, two writers, invalid replacement, import rollback and Trash use the same durable state', async () => {
  const seed = await load()
  assert.deepEqual(seed, blank())
  const a = await commit(0, upsert(seed, person, []))
  const withLink = upsert(a, memory, [person.id])
  const writers = await Promise.allSettled([commit(1, withLink), commit(1, withLink)])
  assert.equal(writers.filter((x) => x.status === 'fulfilled').length, 1)
  assert.ok(writers.some((x) => x.status === 'rejected' && x.reason instanceof Conflict))
  const b = await load()
  assert.equal(project(b).edges.length, 1)
  await assert.rejects(commit(2, { ...b, notes: [] }, { kind: 'import' }))
  assert.deepEqual(await load(), b)
  const c = await commit(2, setTrash(b, person.id, true))
  assert.equal(project(c).edges.length, 0)
  const d = await commit(3, setTrash(c, person.id, false))
  assert.deepEqual(d.edges, b.edges)
  const before = IDBObjectStore.prototype.put
  try {
    IDBObjectStore.prototype.put = function (value: unknown, key?: IDBValidKey) {
      if (key === 'live') throw new DOMException('Test interruption', 'QuotaExceededError')
      return before.call(this, value, key)
    }
    await assert.rejects(commit(4, blank(), { kind: 'import' }), { name: 'QuotaExceededError' })
  } finally {
    IDBObjectStore.prototype.put = before
  }
  assert.deepEqual(await load(), d)
  assert.equal(await priorImport(), null)
  await commit(4, blank(), { kind: 'import' })
  assert.deepEqual(await priorImport(), d)
  await assert.rejects(recover(), Conflict)
  const db = await new Promise<IDBDatabase>((resolve) => {
    const r = indexedDB.open(storageName)
    r.onsuccess = () => resolve(r.result)
  })
  const tx = db.transaction('records', 'readwrite')
  tx.objectStore('records').put({ format: 55 }, 'live')
  await new Promise<void>((resolve) => {
    tx.oncomplete = () => resolve()
  })
  db.close()
  await assert.rejects(load(), /Unreadable/)
  await recover()
  assert.deepEqual((await load()).notes, d.notes)
})

test('recent visits persist across reload without blocking writers or leaking after replacement', async () => {
  const { rememberVisit } = await import('../lib/storage')
  const library = await load()
  const saved = await commit(library.generation, upsert(blank(), person, []))
  const recent = { ...saved.recent, personal: [person.id] }
  await rememberVisit({ ...saved, recent })
  assert.deepEqual((await load()).recent, recent)
  const replaced = await commit(saved.generation, blank(), { kind: 'import' })
  await rememberVisit({ ...saved, recent })
  assert.deepEqual(await load(), replaced)
})
