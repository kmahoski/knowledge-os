import { blank } from './core'
import { applyEntry, captureEntry } from './entry-save'
import { storageName } from './identity'
import { validate } from './interchange'
import { applyEdits, hasEdits, planEdits, type Edits } from './note-edits'
import type { Library, Note } from './types'

type Stored = { format: 1; library: Library }
export type Change = { kind: 'edit' | 'import' | 'undo-import' }
export class Conflict extends Error {
  constructor() {
    super(
      'A newer copy was saved in another tab. Your changes are still here. Keep a copy of your draft before reloading.',
    )
  }
}

let connection: Promise<IDBDatabase> | undefined
function open() {
  if (connection) return connection
  connection = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(storageName, 1)
    let blocked = false
    request.onupgradeneeded = () => request.result.createObjectStore('records')
    request.onblocked = () => {
      blocked = true
      reject(new Error('Close other tabs and retry the upgrade.'))
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      if (blocked) return db.close()
      db.onclose = () => {
        connection = undefined
      }
      db.onversionchange = () => {
        db.close()
        connection = undefined
      }
      resolve(db)
    }
  })
  connection.catch(() => {
    connection = undefined
  })
  return connection
}

function decode(value: unknown): Stored {
  if (
    !value ||
    typeof value !== 'object' ||
    !('format' in value) ||
    value.format !== 1 ||
    !('library' in value)
  ) {
    throw new Error('Unreadable storage format. Try the recovery copy.')
  }
  return { format: 1, library: validate(value.library) }
}

function initial(): Stored {
  return { format: 1, library: blank() }
}

type ReplacementRead = { visits: unknown; checkpoint: unknown }
type Prepare = (current: Stored, checkpoint?: Stored) => Stored

// No async work between reading the head and scheduling writes. IndexedDB
// serializes readwrite transactions and reports success only at oncomplete.
async function transaction<T>(
  mode: IDBTransactionMode,
  key: IDBValidKey,
  work: (value: unknown, store: IDBObjectStore, base?: unknown, replacement?: ReplacementRead) => T,
  replace?: { generation: number; undo: boolean },
): Promise<T> {
  const db = await open()
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction('records', mode)
    const store = tx.objectStore('records')
    let result: T, failure: unknown
    tx.onabort = () => reject(failure ?? tx.error ?? new Error('Storage interrupted. Try again.'))
    tx.oncomplete = () => resolve(result)
    const request = store.get(key)
    // Read all inputs to a replacement before writing anything. Requests on
    // one transaction complete in order, including a possible edit baseline.
    const visits = replace && store.get(['visits', replace.generation])
    const checkpoint = replace?.undo ? store.get('before-import') : undefined
    const ready = checkpoint ?? visits ?? request
    const run = (base?: unknown, value: unknown = request.result) => {
      try {
        const inputs = visits
          ? { visits: visits.result, checkpoint: checkpoint?.result }
          : undefined
        result = work(value, store, base, inputs)
      } catch (error) {
        failure = error
        tx.abort()
      }
    }
    ready.onsuccess = () => {
      if (key !== 'live') return run()
      if (request.result === undefined) {
        // A new library has no records. A missing head with data still on
        // disk must go through recovery, never an implicit fresh start.
        const count = store.count()
        count.onsuccess = () => run(undefined, count.result ? null : undefined)
        return
      }
      if (!hasEdits(request.result)) return run()
      const base = store.get('edit-base')
      base.onsuccess = () => run(base.result)
    }
  })
}

export async function load() {
  const library = await transaction('readonly', 'live', (value, _store, base) =>
    value === undefined
      ? initial().library
      : decode(hasEdits(value) ? applyEdits(value, base) : value).library,
  )
  return transaction('readonly', ['visits', library.generation], (value) =>
    withVisits(library, value),
  )
}

function withVisits(library: Library, value: unknown): Library {
  if (
    !value ||
    typeof value !== 'object' ||
    !('generation' in value) ||
    !('recent' in value) ||
    value.generation !== library.generation
  )
    return library
  return { ...library, recent: decodeVisits(value.recent, library) }
}

function decodeVisits(value: unknown, db: Library) {
  const result = { ...db.recent }
  if (value && typeof value === 'object' && Object.hasOwn(value, db.view)) {
    const items = (value as Record<string, unknown>)[db.view]
    const ids = new Set(
      db.notes
        .filter(
          (n) =>
            n.home === db.view ||
            (db.view === 'connected' && (n.home === 'personal' || n.home === 'domain')),
        )
        .map((n) => n.id),
    )
    if (
      Array.isArray(items) &&
      items.every((id) => typeof id === 'string' && ids.has(id)) &&
      new Set(items).size === items.length
    )
      result[db.view] = items
  }
  return result
}

// A visit should survive immediate navigation. Queue a single write on the
// existing connection without waiting for a read callback. A stale tab can
// only update its own generation's metadata.
export async function rememberVisit(db: Library) {
  const client = await open()
  return new Promise<void>((resolve, reject) => {
    const tx = client.transaction('records', 'readwrite')
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error)
    tx.objectStore('records').put(
      { generation: db.generation, recent: { [db.view]: db.recent[db.view] } },
      ['visits', db.generation],
    )
    tx.commit()
  })
}

// The preview identifies a checkpoint. The transaction reads and validates
// that checkpoint again so no caller-supplied content can replace it.
function undoCheckpoint(reviewed: number): Prepare {
  return (current, checkpoint) => {
    if (!checkpoint || checkpoint.library.generation !== reviewed) throw new Conflict()
    const generation = current.library.generation + 1
    if (!Number.isSafeInteger(generation)) throw new Error('Invalid update number.')
    return { ...checkpoint, library: { ...checkpoint.library, generation } }
  }
}

export function priorImport() {
  return transaction('readonly', 'before-import', (value) =>
    value === undefined ? null : decode(value).library,
  )
}

export function commitEntry(db: Library, note: Note, linked: string[]) {
  const edit = captureEntry(db, note, linked)
  return save(db.generation, { kind: 'edit' }, (current) => ({
    format: 1,
    library: applyEntry(current.library, edit),
  }))
}

export function commit(expected: number, next: Library, change: Change = { kind: 'edit' }) {
  if (change.kind === 'undo-import')
    return save(expected, { ...change }, undoCheckpoint(next.generation))
  const candidate = structuredClone(next)
  return save(expected, { ...change }, (current) => ({
    format: 1,
    library: validate({ ...candidate, generation: current.library.generation + 1 }),
  }))
}

function save(expected: number, change: Change, prepare: Prepare) {
  const replacement =
    change.kind === 'edit'
      ? undefined
      : { generation: expected, undo: change.kind === 'undo-import' }
  return transaction(
    'readwrite',
    'live',
    (value, store, base, inputs) => {
      const current =
        value === undefined ? initial() : decode(hasEdits(value) ? applyEdits(value, base) : value)
      if (current.library.generation !== expected) throw new Conflict()
      const checkpoint = inputs?.checkpoint === undefined ? undefined : decode(inputs.checkpoint)
      const saved = prepare(current, checkpoint)
      const previous = hasEdits(value) ? (value as Edits) : undefined
      const changes =
        change.kind === 'edit' ? planEdits(current.library, saved.library, previous) : undefined
      store.delete(IDBKeyRange.bound(['visits', 0], ['visits', Number.MAX_SAFE_INTEGER]))
      if (changes) {
        if (previous) store.put(previous, 'previous-edits')
        else {
          // The first edit establishes independent live and recovery baselines.
          store.put(current, 'edit-base')
          store.put(current, 'last-good')
          store.delete('previous-edits')
        }
        store.put(changes, 'live')
        return saved.library
      }
      store.delete('edit-base')
      store.delete('previous-edits')
      // One rolling recovery copy, plus one explicit pre-import checkpoint.
      const previousState = inputs
        ? { ...current, library: withVisits(current.library, inputs.visits) }
        : current
      if (inputs) store.put(previousState, 'before-import')
      store.put(previousState, 'last-good')
      store.put(saved, 'live')
      return saved.library
    },
    replacement,
  )
}

// A damaged head can be recovered only after explicit confirmation. Never
// replace a good copy if another tab already repaired it.
export function recover() {
  return transaction('readwrite', 'live', (value, store, base) => {
    if (value === undefined) throw new Error('No library to recover.')
    let invalid = false
    try {
      decode(hasEdits(value) ? applyEdits(value, base) : value)
    } catch {
      invalid = true
    }
    if (!invalid) throw new Conflict()
    const damagedBase = store.get('edit-base')
    const previous = store.get('last-good')
    const edits = store.get('previous-edits')
    edits.onsuccess = () => {
      try {
        const copy = decode(
          edits.result === undefined ? previous.result : applyEdits(edits.result, previous.result),
        )
        store.put({ value, base: damagedBase.result }, 'damaged')
        // Repeated recoveries must never reuse the previous live generation.
        store.put(
          { ...copy, library: { ...copy.library, generation: copy.library.generation + 1 } },
          'last-good',
        )
        store.delete('previous-edits')
        store.delete('edit-base')
        store.put(
          { ...copy, library: { ...copy.library, generation: copy.library.generation + 2 } },
          'live',
        )
      } catch {
        store.transaction.abort()
      }
    }
  })
}
