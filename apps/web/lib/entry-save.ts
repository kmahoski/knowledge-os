import { upsert } from './core'
import { check, ids, list, note, validate } from './schema'
import type { Library, Note } from './types'

// Detach only the editor's inputs before queuing the IndexedDB transaction.
// Neither caller-owned library records nor a stale projection are authoritative.
export function captureEntry(db: Library, entry: Note, linked: string[]) {
  const { view } = db
  return structuredClone({ view, entry, linked, recent: db.recent[view] })
}

export type EntryEdit = ReturnType<typeof captureEntry>

// Call only with a fully validated live record, after checking its generation.
export function applyEntry(current: Library, edit: EntryEdit): Library {
  const { view } = current
  check(view === edit.view, 'The active workspace changed')
  const entry = note(edit.entry)
  const linked = ids([...new Set(list(edit.linked))])
  const recent = ids(edit.recent).filter((id) => id !== entry.id)
  const generation = current.generation + 1
  check(Number.isSafeInteger(generation), 'Invalid update number')
  // upsert checks the live collection, home and visible endpoints, retains
  // hidden edges and replaces exactly one note without changing its ID.
  const next = upsert(current, entry, linked)
  next.generation = generation
  next.recent = { ...current.recent, [view]: [entry.id, ...recent] }

  // Insertion and link changes still require a complete reference check.
  // Reused edges keep their object identity and order in upsert.
  if (
    next.notes.length !== current.notes.length ||
    next.edges.length !== current.edges.length ||
    next.edges.some((edge, index) => edge !== current.edges[index])
  )
    return validate(next)

  // All other fields are taken from the validated head. Recent navigation
  // may include previously visited subjects now excluded from Connected.
  if (recent.length) {
    const pending = new Set(recent)
    for (const n of current.notes) {
      if (
        n.home === view ||
        (view === 'connected' && (n.home === 'personal' || n.home === 'domain'))
      )
        pending.delete(n.id)
      if (!pending.size) break
    }
    check(!pending.size, 'Invalid recent note')
  }
  return next
}
