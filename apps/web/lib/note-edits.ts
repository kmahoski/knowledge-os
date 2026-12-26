import type { Library, Note } from './types'
import { check, list, note, record } from './schema'

// A local record only. One complete baseline and at most one replacement
// per edited note. Past this size, fold the changes into a full snapshot.
const threshold = 128
const maxChanges = 64
export type Edits = {
  format: 'note-edits-v1'
  base: number
  generation: number
  notes: Note[]
  recent: Library['recent']
}

export function hasEdits(value: unknown): value is { format: 'note-edits-v1' } {
  return (
    !!value && typeof value === 'object' && 'format' in value && value.format === 'note-edits-v1'
  )
}

// The caller passes the result through the same full schema validator as
// a regular snapshot. A mismatched or missing baseline must never look empty.
export function applyEdits(value: unknown, baseline: unknown) {
  const patch = record(value, ['format', 'base', 'generation', 'notes', 'recent'])
  const base = record(baseline, ['format', 'library'])
  const library = record(base.library)
  check(
    patch.format === 'note-edits-v1' &&
      typeof patch.base === 'number' &&
      Number.isSafeInteger(patch.base) &&
      patch.base >= 0 &&
      patch.base === library.generation &&
      typeof patch.generation === 'number' &&
      patch.generation > patch.base,
    'Invalid edit baseline',
  )
  const notes = list(patch.notes)
  check(notes.length > 0 && notes.length <= maxChanges, 'Invalid edit record')
  const changes = new Map<string, Note>()
  for (const entry of notes) {
    const next = note(entry)
    check(!changes.has(next.id), 'Repeated note edit')
    changes.set(next.id, next)
  }
  const merged = list(library.notes).map((entry) => {
    const previous = entry as Note
    const next = changes.get(previous.id)
    if (!next) return entry
    check(previous.home === next.home, 'Edit changed a workspace')
    changes.delete(previous.id)
    return next
  })
  check(!changes.size, 'Edit has no original note')
  return {
    ...base,
    library: { ...library, generation: patch.generation, recent: patch.recent, notes: merged },
  }
}

function sameNote(a: Note, b: Note) {
  if (a === b) return true
  if (Object.keys(a).length !== Object.keys(b).length) return false
  for (const key of Object.keys(a) as (keyof Note)[]) {
    if (key !== 'tags' && (!Object.hasOwn(b, key) || a[key] !== b[key])) return false
  }
  return a.tags.length === b.tags.length && a.tags.every((tag, i) => tag === b.tags[i])
}

// Only coalesce validated edits with unchanged membership, order, settings
// and edges. A structural change uses the normal complete checkpoint path.
export function planEdits(current: Library, next: Library, previous?: Edits): Edits | undefined {
  if (
    current.notes.length < threshold ||
    current.notes.length !== next.notes.length ||
    current.edges.length !== next.edges.length
  )
    return
  const { notes, edges, recent, generation, ...settings } = next
  const { notes: prior, edges: wires, recent: _recent, generation: base, ...before } = current
  void _recent // Navigation metadata is replaced with the latest snapshot below.
  if (JSON.stringify(settings) !== JSON.stringify(before)) return
  if (
    edges.some((e, i) => e.id !== wires[i].id || e.from !== wires[i].from || e.to !== wires[i].to)
  )
    return
  const changes = new Map(previous?.notes.map((n) => [n.id, n]))
  for (let i = 0; i < notes.length; i++) {
    const old = prior[i],
      n = notes[i]
    if (old.id !== n.id || old.home !== n.home) return
    if (!sameNote(old, n)) changes.set(n.id, n)
    if (changes.size > maxChanges) return
  }
  if (!changes.size) return
  return {
    format: 'note-edits-v1',
    base: previous?.base ?? base,
    generation,
    recent,
    notes: [...changes.values()],
  }
}
