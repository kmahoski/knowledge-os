import 'fake-indexeddb/auto'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { IDBFactory } from 'fake-indexeddb'
import { blank, project } from '../lib/core'
import { storageName } from '../lib/identity'
import { commit, Conflict, load, priorImport, recover, rememberVisit } from '../lib/storage'
import type { Library } from '../lib/types'
import { syntheticLibrary } from './library-fixture'

// Read and damage only the disposable in-process store, never a real profile.
async function raw(key: string, change?: { value?: unknown }) {
  assert.ok(indexedDB instanceof IDBFactory)
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(storageName)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  try {
    return await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction('records', change ? 'readwrite' : 'readonly')
      const store = tx.objectStore('records')
      const before = store.get(key)
      if (change) {
        if ('value' in change) store.put(change.value, key)
        else store.delete(key)
      }
      tx.oncomplete = () => resolve(before.result)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

async function seed() {
  return commit((await load()).generation, syntheticLibrary(150), { kind: 'import' })
}

function edit(db: Library, index: number, body: string) {
  const next = structuredClone(db)
  next.notes[index].body = body
  next.recent.connected = [next.notes[index].id]
  return commit(db.generation, next)
}

test('repeat edits only rewrite changed entries, reject stale writers and roll back both records', async () => {
  const db = await seed()
  const a = await edit(db, 1, 'First visit')
  const before = IDBObjectStore.prototype.put
  const writes: IDBValidKey[] = []
  let interrupt = false
  let b: Library
  try {
    IDBObjectStore.prototype.put = function (value: unknown, key?: IDBValidKey) {
      if (key) writes.push(key)
      if (interrupt && key === 'live')
        throw new DOMException('Test interruption', 'QuotaExceededError')
      return before.call(this, value, key)
    }
    b = await edit(a, 0, 'A friend')
    assert.deepEqual(writes, ['previous-edits', 'live'])
    assert.deepEqual(await load(), b)
    assert.equal(((await raw('live')) as { notes: unknown[] }).notes.length, 2)
    await assert.rejects(edit(a, 0, 'Stale draft'), Conflict)
    interrupt = true
    await assert.rejects(edit(b, 1, 'Lost write'), { name: 'QuotaExceededError' })
    assert.deepEqual(await load(), b)
  } finally {
    IDBObjectStore.prototype.put = before
  }
  await raw('edit-base', { value: { format: 90 } })
  await assert.rejects(load())
  await recover()
  const restored = await load()
  assert.deepEqual(restored, { ...a, generation: b.generation + 1 })
  assert.deepEqual(((await raw('damaged')) as { base: unknown }).base, { format: 90 })
  await assert.rejects(edit(b, 0, 'Another stale draft'), Conflict)
  await assert.rejects(recover(), Conflict)
  await raw('live', {})
  await recover()
  assert.equal((await load()).generation, restored.generation + 1)
  await assert.rejects(edit(restored, 0, 'Earlier recovery'), Conflict)
})

test('missing or malformed head never silently opens a blank workspace', async () => {
  for (const damage of [{}, { value: { format: 77 } }]) {
    const db = await seed()
    const a = await edit(db, 1, 'Original visit')
    await edit(a, 1, 'Next visit')
    const baseline = await raw('edit-base')
    await raw('live', damage)
    await assert.rejects(load())
    await assert.rejects(commit(0, blank()))
    await recover()
    assert.deepEqual((await load()).notes, a.notes)
    assert.deepEqual(((await raw('damaged')) as { base: unknown }).base, baseline)
  }
})

test('a full checkpoint folds edits without losing hidden links, trash or pre-import data', async () => {
  const db = await seed()
  const first = structuredClone(db)
  for (const n of first.notes.slice(0, 64)) n.star = !n.star
  first.notes[2].trashed = true
  const a = await commit(db.generation, first)
  assert.equal(((await raw('live')) as { notes: unknown[] }).notes.length, 64)
  const b = await edit(a, 64, 'One more')
  assert.equal(await raw('edit-base'), undefined)
  assert.equal(await raw('previous-edits'), undefined)
  assert.deepEqual(await load(), b)
  const c = await edit(b, 1, 'Later')
  const d = await commit(c.generation, { ...c, edges: c.edges.slice(1) })
  assert.equal(await raw('edit-base'), undefined)
  assert.deepEqual((await load()).edges, db.edges.slice(1))
  const e = await edit(d, 1, 'Latest')
  const replaced = await commit(e.generation, blank(), { kind: 'import' })
  const saved = await priorImport()
  assert.deepEqual(saved, e)
  await commit(replaced.generation, saved!, { kind: 'undo-import' })
  const after = await load()
  assert.deepEqual(after, { ...e, generation: replaced.generation + 1 })
  assert.equal(after.notes[2].trashed, true)
  assert.ok(!project(after).edges.some((edge) => edge.id === 'hidden-link'))
  assert.ok(
    project({ ...after, included: ['ml', 'math'] }).edges.some((edge) => edge.id === 'hidden-link'),
  )
})

test('replacement and undo keep the last visits, pending edits and hidden edge in both directions', async () => {
  const edited = await edit(await seed(), 1, 'A return to the gallery')
  const visited = {
    ...edited,
    recent: { ...edited.recent, connected: ['entry-3', 'museum'] },
  }
  await rememberVisit(visited)
  assert.deepEqual(await load(), visited)
  const next = await commit(edited.generation, syntheticLibrary(10), { kind: 'import' })
  const checkpoint = await priorImport()
  assert.deepEqual(checkpoint?.recent, visited.recent)
  assert.deepEqual(checkpoint, visited)
  const latest = { ...next, recent: { ...next.recent, connected: ['mira'] } }
  await rememberVisit(latest)
  await assert.rejects(commit(edited.generation, visited, { kind: 'undo-import' }), Conflict)
  const put = IDBObjectStore.prototype.put
  try {
    IDBObjectStore.prototype.put = function (value: unknown, key?: IDBValidKey) {
      if (key === 'live') throw new DOMException('Interrupted undo', 'QuotaExceededError')
      return put.call(this, value, key)
    }
    await assert.rejects(commit(next.generation, visited, { kind: 'undo-import' }), {
      name: 'QuotaExceededError',
    })
  } finally {
    IDBObjectStore.prototype.put = put
  }
  assert.deepEqual(await load(), latest)
  assert.deepEqual(await priorImport(), visited)
  const restored = await commit(next.generation, visited, { kind: 'undo-import' })
  assert.deepEqual(restored, { ...visited, generation: next.generation + 1 })
  assert.deepEqual(await load(), restored)
  assert.deepEqual(await priorImport(), latest)
})

test('undo trusts only the checked recovery copy, and rejects missing or stale checkpoints', async () => {
  const before = await seed()
  const after = await commit(before.generation, blank(), { kind: 'import' })
  const undo = (preview: Library) => commit(after.generation, preview, { kind: 'undo-import' })
  await assert.rejects(undo({ ...before, generation: before.generation - 1 }), Conflict)
  const original = await raw('before-import', {})
  await assert.rejects(undo(before))
  assert.deepEqual(await load(), after)
  await raw('before-import', { value: { format: 20 } })
  await assert.rejects(undo(before))
  assert.deepEqual(await load(), after)
  await raw('before-import', { value: original })
  const result = await undo({ ...before, notes: [], edges: [] })
  assert.deepEqual(result, { ...before, generation: after.generation + 1 })
  assert.deepEqual(await load(), result)
})

test('malformed changes cannot replace a hidden owner or break the recovery copy', async () => {
  const seedData = await seed()
  const saved = await edit(seedData, 1, 'Recorded visit')
  const current = (await raw('live')) as { notes: Library['notes']; base: number }
  const [note] = current.notes
  for (const fields of [
    { base: current.base - 1 },
    { generation: current.base },
    { generation: 1.5 },
    { notes: [note, note] },
    { notes: [{ ...note, id: 'missing' }] },
    { notes: [{ ...note, id: 'hidden-math' }] },
    { notes: [{ ...note, home: 'domain', c: 'math' }] },
    { notes: [{ ...note, date: '2018-02-30' }] },
    { extra: true },
  ]) {
    await raw('live', { value: { ...current, ...fields } })
    await assert.rejects(load())
    await assert.rejects(edit(saved, 1, 'Would overwrite a damaged head'))
  }
  await recover()
  assert.deepEqual(await load(), { ...seedData, generation: saved.generation + 1 })
})
