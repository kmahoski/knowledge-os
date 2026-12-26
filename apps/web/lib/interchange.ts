import {
  check,
  collection,
  collectionFields,
  ids,
  list,
  note,
  noteFields,
  orderedLinks,
  preferences,
  record,
  validate,
} from './schema'
import { visible } from './scope'
import type { Library, Projection } from './types'

export { validate }

function readSpace(value: unknown, home: string) {
  const raw = record(value, [
    'version',
    'workspace',
    'collections',
    'nodes',
    'links',
    'recent',
    'options',
  ])
  check(
    raw.version === 1 && (raw.workspace === undefined || raw.workspace === home),
    'Unexpected workspace or version',
  )
  const collections = list(raw.collections).map((item) =>
    collection({ ...record(item, collectionFields), home }),
  )
  const notes = list(raw.nodes).map((item) => {
    const row = record(item, noteFields)
    // Legacy notes have only one timestamp. Keep it as the earliest known edit.
    check(
      [row.x, row.y, row.size, row.rank].every(Number.isFinite),
      'Missing legacy graph geometry',
    )
    const entry: Record<string, unknown> = { ...row, home, created: row.updated }
    if (entry.date === '') delete entry.date
    return note(entry)
  })
  const members = new Set(notes.map((n) => n.id))
  const edges = orderedLinks(raw.links)
  check(
    edges.every((e) => members.has(e.from) && members.has(e.to)),
    'Invalid workspace connection',
  )
  return {
    collections,
    notes,
    edges,
    members,
    recent: ids(raw.recent),
    options: preferences(raw.options),
  }
}

function fromV2(value: unknown, generation: number): Library {
  const raw = record(value, [
    'version',
    'view',
    'included',
    'examples',
    'personal',
    'domain',
    'bridges',
    'connected',
  ])
  const personal = readSpace(raw.personal, 'personal')
  const domain = readSpace(raw.domain, 'domain')
  const connected = record(raw.connected, ['recent', 'options'])
  const bridges = orderedLinks(raw.bridges)
  check(
    bridges.every(
      (e) =>
        (personal.members.has(e.from) && domain.members.has(e.to)) ||
        (domain.members.has(e.from) && personal.members.has(e.to)),
    ),
    'Invalid cross-workspace connection',
  )
  return validate({
    version: 3,
    generation,
    view: raw.view,
    included: raw.included,
    examples: raw.examples,
    dismissed: [],
    collections: [...personal.collections, ...domain.collections],
    notes: [...personal.notes, ...domain.notes],
    edges: [...personal.edges, ...domain.edges, ...bridges],
    recent: { personal: personal.recent, domain: domain.recent, connected: connected.recent },
    options: { personal: personal.options, domain: domain.options, connected: connected.options },
  })
}

function fromV1(raw: Record<string, unknown>, db: Library) {
  const home = raw.workspace === undefined ? 'domain' : raw.workspace
  check(home === 'personal' || home === 'domain', 'Unknown destination workspace')
  const incoming = readSpace(raw, home)
  const collections = [...db.collections.filter((c) => c.home !== home), ...incoming.collections]
  const notes = [...db.notes.filter((n) => n.home !== home), ...incoming.notes]
  const replaced = new Set(db.notes.filter((n) => n.home === home).map((n) => n.id))
  const kept = new Set(notes.map((n) => n.id))
  let lost = 0
  const edges = db.edges.filter(({ from, to }) => {
    if (replaced.has(from) && replaced.has(to)) return false
    if (kept.has(from) && kept.has(to)) return true
    lost++
    return false
  })
  const previous = new Set(db.collections.map((c) => c.id))
  const subjects = collections.filter((c) => c.home === 'domain').map((c) => c.id)
  const available = new Set(subjects)
  const library = validate({
    ...db,
    view: home,
    collections,
    notes,
    edges: [...edges, ...incoming.edges],
    included: [
      ...db.included.filter((id) => available.has(id)),
      ...subjects.filter((id) => !previous.has(id)),
    ],
    examples: home === 'personal' ? incoming.notes.some((n) => n.example) : db.examples,
    recent: {
      ...db.recent,
      [home]: incoming.recent,
      connected: db.recent.connected.filter((id) => kept.has(id)),
    },
    options: { ...db.options, [home]: incoming.options },
    dismissed: db.dismissed.filter((key) => key.split(':').every((id) => kept.has(id))),
  })
  const destination = home === 'domain' ? 'Domain Knowledge' : 'Personal'
  const description =
    'Replace only ' +
    destination +
    ' with ' +
    incoming.notes.length +
    ' notes and ' +
    incoming.edges.length +
    ' links, including any hidden records. Keep the other workspace and all valid cross-links.' +
    (lost ? ' This removes ' + lost + ' cross-links whose notes are missing.' : '')
  return { library, description }
}

// Parsing and referential checks are pure. The caller shows the preview and
// commits once, after confirmation and a fresh check of the current generation.
export function preview(input: unknown, db: Library) {
  const raw = record(input)
  check(raw.kind !== 'visible-subset', 'A visible subset cannot replace the whole library')
  if (raw.version === 1) return fromV1(raw, db)
  check(raw.version === 2 || raw.version === 3, 'Unsupported backup version')
  const library = raw.version === 2 ? fromV2(raw, db.generation) : validate(input)
  const owners = new Map(library.notes.map((n) => [n.id, n.home]))
  const bridges = library.edges.filter((e) => owners.get(e.from) !== owners.get(e.to)).length
  const description =
    'Replace all workspaces and settings, including hidden notes and Trash, with ' +
    library.notes.length +
    ' notes and ' +
    library.edges.length +
    ' links (' +
    bridges +
    ' cross-workspace).'
  return { library, description }
}

export function legacy(storage: Pick<Storage, 'getItem'>, db: Library) {
  for (const [key, version] of [
    ['knowledge-os.spaces.v2', 2],
    ['knowledge-os.workspace.v1', 1],
  ] as const) {
    const text = storage.getItem(key)
    if (text === null) continue
    let input: unknown
    try {
      input = JSON.parse(text)
    } catch {
      throw new Error(
        'The earlier workspace cannot be read. Keep the original and import a valid backup.',
      )
    }
    check(record(input).version === version, 'Unexpected legacy workspace version')
    return preview(input, db)
  }
  return null
}

// A projected download deliberately lacks settings, recents and replacement semantics.
export function scopedExport(scope: Projection) {
  const { collections, notes, edges } = visible(scope)
  return { kind: 'visible-subset', version: 3, collections, notes, edges }
}

export function markdown(scope: Projection): string {
  const { collections, notes, edges } = visible(scope)
  const groups = new Map(collections.map((c) => [c.id, c.name]))
  const byId = new Map(notes.map((n) => [n.id, n]))
  const links = new Map(notes.map((n) => [n.id, [] as string[]]))
  for (const { from, to } of edges) {
    const source = byId.get(from),
      target = byId.get(to)
    if (!source || !target) continue
    links.get(from)!.push('- Links to [[' + target.title + ']] (' + to + ')')
    links.get(to)!.push('- Linked from [[' + source.title + ']] (' + from + ')')
  }
  return notes
    .map((n) => {
      const fields = [
        n.home + ' / ' + groups.get(n.c) + ' · ' + n.id,
        n.date ? 'Event date ' + n.date : '',
        'Created ' + n.created + ' · Updated ' + n.updated,
        n.star ? 'Starred' : '',
        n.tags.map((t) => '#' + t).join(' '),
      ].filter(Boolean)
      const connections = links.get(n.id)!
      return (
        '# ' +
        n.title +
        '\n\n' +
        fields.join('  \n') +
        '\n\n' +
        n.body +
        (connections.length ? '\n\n## Connections\n\n' + connections.join('\n') : '')
      )
    })
    .join('\n\n---\n\n')
}
