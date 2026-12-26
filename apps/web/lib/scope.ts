import type { Library, Note, Projection } from './types'

// Resolve membership before calculating metadata, neighbors or suggestions.
// Graph focus, date filters and tag filters belong downstream of this boundary.
function scope(db: Library, view: string, deleted: boolean): Projection {
  const included = new Set(db.included)
  const collections = db.collections.filter((c) =>
    view === 'connected'
      ? c.home === 'personal' || (c.home === 'domain' && included.has(c.id))
      : c.home === view,
  )
  const owners = new Map(collections.map((c) => [c.id, c.home]))
  const notes = db.notes.filter(
    (n) =>
      owners.get(n.c) === n.home &&
      Boolean(n.trashed) === deleted &&
      (n.home !== 'personal' || !n.example || db.examples),
  )
  const visible = new Set(notes.map((n) => n.id))
  const edges = db.edges.filter((e) => visible.has(e.from) && visible.has(e.to))
  return { collections, notes, edges }
}

export function project(db: Library, view = db.view): Projection {
  return scope(db, view, false)
}

export function trash(db: Library): Note[] {
  return scope(db, db.view, true).notes
}

// Library structurally includes Projection. An accidental full-library
// argument must never widen search results or turn a subset into a backup.
export function visible(input: Projection): Projection {
  return 'view' in input ? project(input as Library) : input
}
