import samples from '../../../fixtures/all-workspaces-v2.json'
import { preview } from './interchange'
import { project, trash, visible } from './scope'
import type { Library, Note, Projection } from './types'

export { project, trash }

export function blank(): Library {
  return {
    version: 3,
    generation: 0,
    view: 'personal',
    examples: false,
    collections: [
      ...samples.personal.collections.map((c) => ({ ...c, home: 'personal' })),
      ...samples.domain.collections.map((c) => ({ ...c, home: 'domain' })),
    ],
    notes: [],
    edges: [],
    included: [...samples.included],
    dismissed: [],
    recent: { personal: [], domain: [], connected: [] },
    options: {
      personal: { ...samples.personal.options },
      domain: { ...samples.domain.options },
      connected: { ...samples.connected.options },
    },
  }
}

export function metadata(scope: Projection) {
  const { notes, collections } = visible(scope)
  const tags = new Map<string, number>()
  const counts = new Map(collections.map((c) => [c.id, 0]))
  for (const n of notes) {
    counts.set(n.c, (counts.get(n.c) ?? 0) + 1)
    for (const tag of new Set(n.tags)) tags.set(tag, (tags.get(tag) ?? 0) + 1)
  }
  return { tags, collections: counts }
}

export function search(scope: Projection, q: string): Note[] {
  const { notes, collections } = visible(scope)
  const query = q.trim().toLowerCase()
  if (!query) return [...notes]
  const names = new Map(collections.map((c) => [c.id, c.name]))
  const terms = query.split(/\s+/)
  return notes
    .filter((n) => {
      const tags = n.tags.map((t) => t.toLowerCase())
      const text = [n.title, n.body, n.date, names.get(n.c), ...tags].join(' ').toLowerCase()
      return terms.every((term) =>
        term.startsWith('#') ? tags.some((t) => t.includes(term.slice(1))) : text.includes(term),
      )
    })
    .sort(
      (a, b) =>
        Number(b.title.toLowerCase().includes(query)) -
        Number(a.title.toLowerCase().includes(query)),
    )
}

export type Suggestion = { id: string; from: string; to: string; reason: string }
export type SuggestionCursor = {
  strength: number
  group: number
  left: number
  right: number
  reverse: boolean
}

function* range(min: number, max: number, reverse: boolean, start = reverse ? max : min) {
  for (let i = start; i >= min && i <= max; i += reverse ? -1 : 1) yield i
}

// A pair first seen here needs strength - 1 more shared groups. We can
// omit any strength - 2 later groups and still find every possible match.
// Omit the largest, then visit the remaining candidates in the original
// group order so that ties and page cursors keep exactly the same meaning.
function candidateRights(
  later: Set<string>[],
  strength: number,
  positions: Map<string, number>,
  first: number,
  last: number,
  reverse: boolean,
) {
  later.sort((a, b) => a.size - b.size)
  const selected = later.slice(0, later.length - (strength - 2))
  // Dense memberships are cheaper to stream directly than collect and sort.
  const work = selected.reduce((sum, group) => sum + group.size, 0)
  if (work >= last - first + 1) return range(first, last, reverse)

  const candidates = new Set<number>()
  for (const members of selected) {
    for (const id of members) {
      const position = positions.get(id)
      if (position !== undefined && position >= first && position <= last) candidates.add(position)
    }
  }
  return [...candidates].sort((a, b) => (reverse ? b - a : a - b))
}

// Build the evidence index from visible memberships only. Keep a position in
// that index instead of retaining every pair or replaying earlier pages.
function* rankedPairs(scope: Projection, dismissed: string[], cursor?: SuggestionCursor) {
  const { notes, edges } = visible(scope)
  const byId = new Map(notes.map((n) => [n.id, n]))
  const tags = new Map<string, Set<string>>()
  const neighbors = new Map<string, Set<string>>()
  const ignored = new Set(dismissed)
  function index(map: Map<string, Set<string>>, key: string, id: string) {
    if (!map.has(key)) map.set(key, new Set())
    map.get(key)!.add(id)
  }
  for (const n of notes) for (const tag of n.tags) index(tags, tag.toLowerCase(), n.id)
  for (const { from, to } of edges) {
    if (!byId.has(from) || !byId.has(to)) continue
    ignored.add(pair(from, to))
    index(neighbors, from, to)
    index(neighbors, to, from)
  }

  const groups: { members: Set<string>; reason: string }[] = []
  const memberships = new Map<string, number[]>()
  let strongest = 0
  function add(members: Set<string>, reason: string) {
    if (members.size < 2) return
    const group = groups.push({ members, reason }) - 1
    for (const id of members) {
      if (!memberships.has(id)) memberships.set(id, [])
      strongest = Math.max(strongest, memberships.get(id)!.push(group))
    }
  }
  for (const [tag, members] of tags) add(members, 'Shared tag #' + tag)
  for (const [id, members] of neighbors) add(members, 'Common neighbor ' + byId.get(id)!.title)

  // Preserve strongest-first order. A pair belongs to its first shared group,
  // so duplicate evidence never needs a growing set of previously emitted IDs.
  const reverse = cursor?.reverse ?? false
  for (const strength of range(1, strongest, !reverse, cursor?.strength)) {
    const tier = strength === cursor?.strength ? cursor : undefined
    for (const group of range(0, groups.length - strength, reverse, tier?.group)) {
      const start = group === tier?.group ? tier : undefined
      const ids = [...groups[group].members].filter((id) => {
        // Earlier groups cannot contribute to a pair first encountered here.
        const list = memberships.get(id)!
        return list.length >= strength && list[list.length - strength] >= group
      })
      if (ids.length < 2) continue
      const positions = new Map<string, number>()
      if (strength > 1) ids.forEach((id, i) => positions.set(id, i))
      for (const left of range(0, ids.length - 2, reverse, start?.left)) {
        const first = left === start?.left && !reverse ? start.right + 1 : left + 1
        const last = left === start?.left && reverse ? start.right - 1 : ids.length - 1
        if (first > last) continue
        const from = ids[left]
        const evidence = memberships.get(from)!
        const rights =
          strength === 1
            ? range(first, last, reverse)
            : candidateRights(
                evidence.slice(evidence.indexOf(group) + 1).map((g) => groups[g].members),
                strength,
                positions,
                first,
                last,
                reverse,
              )
        for (const right of rights) {
          const to = ids[right]
          const id = pair(from, to)
          if (ignored.has(id)) continue
          const shared = evidence.filter((g) => groups[g].members.has(to))
          if (shared.length !== strength || shared[0] !== group) continue
          const reason = shared.map((g) => groups[g].reason).join(' · ')
          yield { item: { id, from, to, reason }, position: { strength, group, left, right } }
        }
      }
    }
  }
}

export function suggestionPage(
  scope: Projection,
  dismissed: string[],
  cursor?: SuggestionCursor,
  size = 20,
) {
  if (!Number.isSafeInteger(size) || size < 1) throw new RangeError('Invalid page size.')
  const items: Suggestion[] = []
  let first: SuggestionCursor | undefined, last: SuggestionCursor | undefined
  let more = false
  for (const { item, position } of rankedPairs(scope, dismissed, cursor)) {
    if (items.length === size) {
      more = true
      break
    }
    items.push(item)
    first ??= { ...position, reverse: !cursor?.reverse }
    last = { ...position, reverse: !!cursor?.reverse }
  }
  const forward = more ? last : undefined
  const back = cursor ? first : undefined
  return cursor?.reverse
    ? { items: items.reverse(), previous: forward, next: back }
    : { items, previous: back, next: forward }
}

// Explicit full traversal for callers comparing small synthetic fixtures.
export function suggestions(scope: Projection, dismissed: string[]) {
  return Array.from(rankedPairs(scope, dismissed), ({ item }) => item)
}

function pair(a: string, b: string) {
  return a < b ? a + ':' + b : b + ':' + a
}

function unavailable(): never {
  throw new Error(
    'This note or connection is unavailable here. Reopen its workspace and try again.',
  )
}

export function upsert(db: Library, note: Note, linked: string[]): Library {
  const current = project(db)
  const visible = new Set(current.notes.map((n) => n.id))
  const prior = db.notes.find((n) => n.id === note.id)
  if (prior && (!visible.has(note.id) || prior.home !== note.home)) unavailable()
  if (!current.collections.some((c) => c.id === note.c && c.home === note.home)) unavailable()
  const pending = new Set(linked)
  if (pending.has(note.id) || linked.some((id) => !visible.has(id))) unavailable()

  // Reconcile only the visible neighborhood. Keep original edge IDs, order
  // and direction, even when the edit was initiated from the incoming side.
  const edges = db.edges.filter(({ from, to }) => {
    if (from !== note.id && to !== note.id) return true
    const other = from === note.id ? to : from
    return !visible.has(other) || pending.delete(other)
  })
  for (const to of pending) edges.push({ id: crypto.randomUUID(), from: note.id, to })
  const saved = { ...note, created: prior?.created ?? note.created }
  delete saved.trashed
  delete saved.example
  const notes = prior ? db.notes.map((n) => (n.id === note.id ? saved : n)) : [...db.notes, saved]
  return { ...db, notes, edges }
}

export function link(db: Library, from: string, to: string): Library {
  const { notes, edges } = project(db)
  if (from === to || !notes.some((n) => n.id === from) || !notes.some((n) => n.id === to))
    unavailable()
  if (edges.some((e) => pair(e.from, e.to) === pair(from, to))) return db
  return { ...db, edges: [...db.edges, { id: crypto.randomUUID(), from, to }] }
}

export function unlink(db: Library, edgeId: string): Library {
  if (!project(db).edges.some((e) => e.id === edgeId)) unavailable()
  return { ...db, edges: db.edges.filter((e) => e.id !== edgeId) }
}

export function setTrash(db: Library, id: string, trashed: boolean): Library {
  const candidates = trashed ? project(db).notes : trash(db)
  if (!candidates.some((n) => n.id === id)) unavailable()
  return { ...db, notes: db.notes.map((n) => (n.id === id ? { ...n, trashed } : n)) }
}

export function addExamples(db: Library, home: string): Library {
  if (home !== 'personal' && home !== 'domain') unavailable()
  const examples = home === 'personal' || db.examples
  const sample = preview(samples, db).library
  const incoming = sample.notes.filter((n) => n.home === home)
  const existing = new Map(db.notes.map((n) => [n.id, n]))

  // Showing existing samples is strictly a visibility change. Never recreate
  // removed links, replace authored examples or restore a note from Trash.
  if (db.options[home].samplesLoaded || incoming.every((n) => existing.get(n.id)?.home === home)) {
    return { ...db, examples }
  }
  const collections = [...db.collections]
  for (const c of sample.collections.filter((c) => c.home === home)) {
    const present = collections.find((x) => x.id === c.id)
    if (!present) collections.push(c)
    else if (present.home !== home) throw new Error('A sample collection ID is already in use.')
  }
  if (incoming.some((n) => existing.has(n.id)))
    throw new Error('A sample note ID is already in use.')
  const other = home === 'personal' ? 'domain' : 'personal'
  const both =
    db.options[other].samplesLoaded ||
    sample.notes.filter((n) => n.home === other).every((n) => existing.get(n.id)?.home === other)
  const added = new Set(incoming.map((n) => n.id))
  const edges = sample.edges.filter(
    ({ from, to }) =>
      (added.has(from) && added.has(to)) ||
      (both && ((added.has(from) && existing.has(to)) || (added.has(to) && existing.has(from)))),
  )
  return {
    ...db,
    examples,
    collections,
    notes: [...db.notes, ...incoming],
    edges: [...db.edges, ...edges],
    options: { ...db.options, [home]: { ...db.options[home], samplesLoaded: true } },
  }
}
