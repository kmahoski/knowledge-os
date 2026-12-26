import type { Collection, Edge, Library, Note } from './types'

// Keep errors actionable without quoting a note, a tag or an imported field.
export function check(ok: unknown, cause = 'Invalid backup data'): asserts ok {
  if (!ok) throw new Error(cause + '. Check the source or choose another backup.')
}

export function record(value: unknown, keys?: string[]): Record<string, unknown> {
  check(value !== null && typeof value === 'object' && !Array.isArray(value))
  check(Object.getPrototypeOf(value) === Object.prototype)
  for (const key of Object.keys(value)) {
    check(
      !Object.hasOwn(Object.prototype, key) && (!keys || keys.includes(key)),
      'Unsupported fields in this backup',
    )
  }
  return value as Record<string, unknown>
}

export function list(value: unknown): unknown[] {
  check(Array.isArray(value))
  return value
}

function text(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.length <= max && !!value.trim()
}

function id(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[\w-]{1,128}$/.test(value) &&
    !Object.hasOwn(Object.prototype, value)
  )
}

export function ids(value: unknown): string[] {
  const values = list(value)
  const unique = new Set<string>()
  for (const item of values) {
    check(id(item) && !unique.has(item), 'Missing or duplicate IDs')
    unique.add(item)
  }
  return values as string[]
}

const daysInMonth = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
const dayFormat = /^\d{4}-\d\d-\d\d$/
// The original samples use local times, while new edits normally use UTC.
const timestampFormat =
  /^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)?$/

// Both formats have a checked YYYY-MM-DD prefix. Test the calendar directly
// without allocating Date objects, normalizing invalid dates or applying a zone.
function calendar(value: string) {
  const month = Number(value.slice(5, 7))
  const date = Number(value.slice(8, 10))
  if (month < 1 || month > 12 || date < 1) return false
  if (month !== 2 || date !== 29) return date <= daysInMonth[month - 1]
  const year = Number(value.slice(0, 4))
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
}

function day(value: unknown): value is string {
  return typeof value === 'string' && dayFormat.test(value) && calendar(value)
}

function timestamp(value: unknown) {
  return typeof value === 'string' && timestampFormat.test(value) && calendar(value)
}

export const collectionFields = ['id', 'name', 'icon', 'color']
export const noteFields = [
  'id',
  'title',
  'c',
  'body',
  'tags',
  'updated',
  'star',
  'date',
  'x',
  'y',
  'size',
  'rank',
  'example',
]

const collectionKeys = [...collectionFields, 'home']
const noteKeys = [...noteFields, 'home', 'created', 'trashed']
const edgeKeys = ['id', 'from', 'to']

export function collection(value: unknown): Collection {
  const c = record(value, collectionKeys)
  check(
    id(c.id) &&
      id(c.home) &&
      text(c.name, 4096) &&
      id(c.icon) &&
      typeof c.color === 'string' &&
      /^#[a-f0-9]{6}$/i.test(c.color),
    'Invalid collection',
  )
  return c as unknown as Collection
}

function coordinate(value: unknown) {
  return typeof value === 'number' && Math.abs(value) <= 1_000_000
}

function dimension(value: unknown) {
  return value === undefined || (typeof value === 'number' && value > 0 && value <= 256)
}

export function note(value: unknown): Note {
  const n = record(value, noteKeys)
  check(
    id(n.id) &&
      id(n.c) &&
      id(n.home) &&
      text(n.title, 4096) &&
      typeof n.body === 'string' &&
      n.body.length <= 16 * 1024 * 1024 &&
      typeof n.star === 'boolean',
    'A note is invalid or too large',
  )
  for (const tag of list(n.tags)) check(text(tag, 1024), 'Invalid tags')
  check(
    timestamp(n.created) &&
      (n.updated === n.created || timestamp(n.updated)) &&
      (n.date === undefined || day(n.date)),
    'Invalid calendar date or timestamp',
  )
  check(
    (n.trashed === undefined || typeof n.trashed === 'boolean') &&
      (n.example === undefined || typeof n.example === 'boolean'),
  )
  check(
    ((n.x === undefined && n.y === undefined) || (coordinate(n.x) && coordinate(n.y))) &&
      dimension(n.size) &&
      dimension(n.rank),
    'Invalid graph geometry',
  )
  return n as unknown as Note
}

export function preferences(value: unknown): Library['options'][string] {
  const options = record(value)
  for (const [key, val] of Object.entries(options)) {
    check(
      id(key) &&
        (typeof val === 'boolean' ||
          Number.isFinite(val) ||
          (typeof val === 'string' && val.length <= 4096)),
      'Invalid view settings',
    )
    if (['labels', 'dots', 'tags', 'samplesLoaded'].includes(key)) check(typeof val === 'boolean')
  }
  return options as Library['options'][string]
}

function indexById<T extends { id: string }>(value: unknown, read: (row: unknown) => T) {
  const rows = list(value)
  const entries = new Map<string, T>()
  for (const row of rows) {
    const entry = read(row)
    entries.set(entry.id, entry)
  }
  check(entries.size === rows.length, 'Conflicting IDs')
  return entries
}

function validateEdges(rows: unknown, notes: Map<string, Note>) {
  const seen = new Set<string>()
  const ids = new Set<string>()
  for (const value of list(rows)) {
    const e = record(value, edgeKeys)
    check(
      typeof e.id === 'string' && /^[\w:-]{1,260}$/.test(e.id) && !ids.has(e.id),
      'Missing or duplicate connection IDs',
    )
    // The index contains only validated note IDs. Membership also proves
    // that neither endpoint contains the colon used to separate the pair.
    const { from, to } = e
    check(
      typeof from === 'string' &&
        typeof to === 'string' &&
        from !== to &&
        notes.has(from) &&
        notes.has(to),
      'A connection has an invalid endpoint',
    )
    const pair = from < to ? from + ':' + to : to + ':' + from
    check(!seen.has(pair), 'Duplicate connection')
    seen.add(pair)
    ids.add(e.id)
  }
}

// The same schema guard protects persisted state and full file replacements.
export function validate(input: unknown): Library {
  const db = record(input, [
    'version',
    'generation',
    'view',
    'included',
    'examples',
    'recent',
    'options',
    'dismissed',
    'collections',
    'notes',
    'edges',
  ])
  check(db.version === 3, 'Unsupported backup version')
  check(
    typeof db.generation === 'number' && Number.isSafeInteger(db.generation) && db.generation >= 0,
  )
  const homes = ['personal', 'domain']
  const views = [...homes, 'connected']
  check(
    typeof db.view === 'string' && views.includes(db.view) && typeof db.examples === 'boolean',
    'Invalid workspace',
  )
  const collections = indexById(db.collections, collection)
  const notes = indexById(db.notes, note)
  const present = new Set([...collections.values()].map((c) => c.home))
  check(
    present.size === homes.length && homes.every((home) => present.has(home)),
    'Invalid collection owner',
  )
  for (const n of notes.values()) {
    check(collections.get(n.c)?.home === n.home, 'A note has no matching home collection')
  }
  validateEdges(db.edges, notes)
  check(
    ids(db.included).every((key) => collections.get(key)?.home === 'domain'),
    'Unknown selected subject',
  )
  const recent = record(db.recent, views)
  const options = record(db.options, views)
  for (const view of views) {
    preferences(options[view])
    check(
      ids(recent[view]).every((key) => {
        const n = notes.get(key)
        return (
          n &&
          (view === 'connected' ? n.home === 'domain' || n.home === 'personal' : n.home === view)
        )
      }),
      'Invalid recent note',
    )
  }
  const dismissed = list(db.dismissed)
  check(new Set(dismissed).size === dismissed.length, 'Invalid dismissed suggestion')
  for (const key of dismissed) {
    check(typeof key === 'string', 'Invalid dismissed suggestion')
    const [a, b, ...extra] = key.split(':')
    check(!extra.length && a < b && notes.has(a) && notes.has(b), 'Invalid dismissed suggestion')
  }
  return db as unknown as Library
}

export function orderedLinks(value: unknown): Edge[] {
  return list(value).map((row) => {
    check(Array.isArray(row) && row.length === 2 && id(row[0]) && id(row[1]), 'Invalid connection')
    const [from, to] = row
    return { id: from + ':' + to, from, to }
  })
}
