import assert from 'node:assert/strict'
import { test } from 'node:test'
import all from '../../../fixtures/all-workspaces-v2.json'
import domain from '../../../fixtures/legacy-domain-v1.json'
import personal from '../../../fixtures/personal-only-v1.json'
import math from '../../../fixtures/math-only-view-v2.json'
import {
  addExamples,
  blank,
  link,
  metadata,
  project,
  search,
  setTrash,
  suggestionPage,
  suggestions,
  trash,
  unlink,
  upsert,
} from '../lib/core'
import { legacy, markdown, preview, scopedExport, validate } from '../lib/interchange'
import type { Library, Note, Projection } from '../lib/types'
import { syntheticLibrary } from './library-fixture'

const now = '2026-12-23T14:30:00.000Z'
function makeNote(id: string, title: string, c: string, fields: Partial<Note> = {}): Note {
  return {
    id,
    title,
    c,
    home: 'personal',
    created: now,
    updated: now,
    tags: [],
    body: '',
    star: false,
    ...fields,
  }
}

function totals({ notes, edges }: Projection) {
  const owners = new Map(notes.map((n) => [n.id, n.home]))
  return [
    notes.length,
    edges.length,
    edges.filter((e) => owners.get(e.from) !== owners.get(e.to)).length,
  ]
}

const mira = makeNote('person-1', 'Mira', 'people')
const visit = makeNote('visit-1', 'Museum Visit', 'memories', {
  date: '2018-04-12',
  body: 'I went with [[Mira]].',
  tags: ['gallery'],
  star: true,
})
const memory = () => upsert(upsert(blank(), mira, []), visit, [mira.id])

test('start empty, save a person and dated memory, reopen by search, year, graph and backlink', () => {
  const db = blank()
  assert.equal(db.view, 'personal')
  assert.equal(db.examples, false)
  assert.equal(project(db).collections.length, 6)
  assert.deepEqual(totals(project(db)), [0, 0, 0])
  const reopened = validate(JSON.parse(JSON.stringify(memory())))
  const graph = project(reopened)
  assert.deepEqual(search(graph, 'museum #Gallery'), [visit])
  assert.deepEqual(search(graph, '2018'), [visit])
  assert.deepEqual(
    graph.notes.filter((n) => n.date?.startsWith('2018-') && n.c === 'memories'),
    [visit],
  )
  assert.equal(graph.edges.length, 1)
  const [backlink] = graph.edges.filter((e) => e.to === mira.id)
  assert.equal(backlink.from, visit.id)
  const renamed = upsert(reopened, { ...mira, title: 'Mira Park' }, [visit.id])
  assert.deepEqual(renamed.edges, reopened.edges)
  assert.equal(renamed.notes.find((n) => n.id === visit.id)?.body, visit.body)
  assert.equal(link(renamed, mira.id, visit.id), renamed)
  const changed = upsert(renamed, { ...visit, updated: '2026-12-24T17:00:00Z' }, [mira.id])
  assert.equal(search(project(changed), '2018')[0].date, visit.date)
  const disconnected = unlink(changed, backlink.id)
  assert.equal(disconnected.edges.length, 0)
  assert.equal(disconnected.notes.find((n) => n.id === visit.id)?.body, visit.body)
})

test('trash retains IDs, dates and edges while removing their visible results', () => {
  const db = memory()
  const deleted = setTrash(db, visit.id, true)
  assert.deepEqual(totals(project(deleted)), [1, 0, 0])
  assert.deepEqual(
    trash(deleted).map((n) => n.id),
    [visit.id],
  )
  assert.deepEqual(trash({ ...deleted, view: 'domain' }), [])
  assert.deepEqual(search(project(deleted), 'museum'), [])
  assert.throws(() => upsert(deleted, visit, []))
  assert.throws(() => setTrash({ ...deleted, view: 'domain' }, visit.id, false))
  const restored = setTrash(validate(structuredClone(deleted)), visit.id, false)
  assert.deepEqual(restored.edges, db.edges)
  assert.equal(restored.notes.find((n) => n.id === visit.id)?.date, visit.date)
  assert.deepEqual(trash(restored), [])
})

test('all four reference formats preserve layout, membership and ordered links on round-trip', () => {
  const full = preview(all, blank()).library
  assert.deepEqual(totals(project(full)), [37, 83, 0])
  assert.deepEqual(totals(project(full, 'domain')), [42, 99, 0])
  assert.deepEqual(totals(project(full, 'connected')), [79, 187, 5])
  const narrowed = preview(math, blank()).library
  assert.deepEqual(narrowed.included, ['math'])
  assert.deepEqual(totals(project(narrowed)), [45, 97, 1])
  assert.equal(narrowed.edges.length, 187)
  assert.deepEqual(narrowed.options.connected, math.connected.options)
  assert.deepEqual(
    full.edges.map((e) => [e.from, e.to]),
    [...personal.links, ...domain.links, ...all.bridges],
  )
  for (const data of [all, math, personal, domain]) {
    const { library } = preview(data, blank())
    assert.deepEqual(preview(JSON.parse(JSON.stringify(library)), blank()).library, library)
  }
  const one = preview(domain, memory()).library
  assert.equal(one.view, 'domain')
  assert.deepEqual(totals(project(one)), [42, 99, 0])
  assert.deepEqual(totals(project(one, 'personal')), [2, 1, 0])
  const two = preview(personal, narrowed).library
  assert.equal(two.view, 'personal')
  assert.deepEqual(totals(project(two)), [37, 83, 0])
  assert.deepEqual(totals(project(two, 'connected')), [45, 97, 1])
  assert.equal(two.edges.length, 187)
  assert.equal(two.notes.find((n) => n.id === 'about')?.x, personal.nodes[0].x)
})

test('examples are explicit and idempotent, preserving local notes, edits and removed links', () => {
  const first = addExamples(memory(), 'domain')
  assert.deepEqual(totals(project(first)), [2, 1, 0])
  assert.deepEqual(totals(project(first, 'domain')), [42, 99, 0])
  const db = addExamples(first, 'personal')
  assert.deepEqual(totals(project(db, 'connected')), [81, 188, 5])
  const sample = db.notes.find((n) => n.id === 'about')!
  const promoted = upsert(db, { ...sample, body: 'An authored introduction' }, [])
  const hidden = { ...promoted, examples: false }
  assert.deepEqual(totals(project(hidden)), [3, 1, 0])
  assert.deepEqual(totals(project(hidden, 'domain')), [42, 99, 0])
  const shown = addExamples(hidden, 'personal')
  assert.deepEqual(shown, promoted)
  assert.deepEqual(addExamples(shown, 'domain'), promoted)
  assert.equal(shown.notes.find((n) => n.id === 'about')?.body, 'An authored introduction')
  const conflict = upsert(blank(), makeNote('mira', 'An unrelated note', 'people'), [])
  assert.throws(() => addExamples(conflict, 'personal'))
})

test('hidden examples and notes in Trash remain linked through visible edits', () => {
  const examples = addExamples(blank(), 'personal')
  const withVisit = upsert(examples, visit, ['mira'])
  const hidden = { ...withVisit, examples: false }
  const changed = upsert(hidden, { ...visit, title: 'A quiet museum' }, [])
  assert.deepEqual(totals(project(changed)), [1, 0, 0])
  assert.deepEqual(totals(project(addExamples(changed, 'personal'))), [38, 84, 0])
  assert.throws(() => link(hidden, visit.id, 'mira'))
  const deleted = setTrash(memory(), mira.id, true)
  const edited = upsert(deleted, { ...visit, body: 'Only this wording changed.' }, [])
  assert.deepEqual(totals(project(setTrash(edited, mira.id, false))), [2, 1, 0])
})

test('excluding a subject isolates metadata, suggestions, results and exports before editing', () => {
  const map = makeNote('map', 'Sound Map', 'ideas', { tags: ['gallery'] })
  const graph = makeNote('theory', 'Graph Theory', 'math', {
    home: 'domain',
    star: true,
    body: 'Hidden synthetic content',
    tags: ['gallery', 'discrete'],
  })
  const connected = { ...memory(), view: 'connected' }
  const db = upsert(upsert(connected, map, []), graph, [map.id])
  const edge = db.edges.find((e) => e.from === graph.id)!
  assert.ok(suggestions(project(db), []).some((p) => p.from === graph.id || p.to === graph.id))
  const narrowed = validate({
    ...db,
    included: ['ml'],
    recent: { ...db.recent, connected: [graph.id] },
  })
  const scope = project(narrowed)
  assert.deepEqual(search(scope, 'graph'), [])
  assert.deepEqual(search(scope, '#discrete'), [])
  assert.ok(!metadata(scope).collections.has('math'))
  assert.ok(!metadata(scope).tags.has('discrete'))
  assert.equal(metadata(scope).tags.get('gallery'), 2)
  assert.equal(scope.notes.filter((n) => n.star).length, 1)
  assert.deepEqual(
    scope.edges.map((e) => e.from),
    [visit.id],
  )
  const ideas = suggestions(scope, narrowed.dismissed)
  // Library is structurally assignable to Projection in TypeScript.
  assert.deepEqual(search(narrowed, 'graph'), [])
  assert.deepEqual(metadata(narrowed), metadata(scope))
  assert.deepEqual(suggestions(narrowed, []), ideas)
  assert.deepEqual(scopedExport(narrowed), scopedExport(scope))
  assert.equal(markdown(narrowed), markdown(scope))
  assert.equal(ideas.length, 1)
  assert.match(ideas[0].reason, /gallery/)
  assert.deepEqual(suggestions(scope, [ideas[0].id]), [])
  for (const printed of [
    JSON.stringify(scopedExport(scope)),
    markdown(scope),
    JSON.stringify(ideas),
  ]) {
    assert.doesNotMatch(printed, /discrete|theory|hidden synthetic|mathematics/i)
  }
  assert.match(markdown(scope), /2018-04-12/)
  assert.match(markdown(scope), /Linked from \[\[Museum Visit\]\]/)
  assert.throws(() => preview(scopedExport(scope), db))
  assert.throws(() => upsert(narrowed, graph, []))
  assert.throws(() => upsert(narrowed, map, [graph.id]))
  assert.throws(() => unlink(narrowed, edge.id))
  assert.throws(() => setTrash(narrowed, graph.id, true))
  assert.throws(() => upsert(db, { ...map, home: 'domain', c: 'math' }, []))
  const edited = upsert(narrowed, { ...map, body: 'A new question' }, [])
  const restored = validate({ ...edited, included: db.included })
  assert.deepEqual(project(restored).edges, db.edges)
  assert.equal(search(project(restored, 'personal'), 'new question')[0].id, map.id)
  assert.deepEqual(search(project(restored), 'graph'), [graph])
})

test('common-neighbor evidence disappears when the neighbor is hidden', () => {
  const bridge = makeNote('subject', 'Hidden algebra', 'math', { home: 'domain' })
  const connected = { ...blank(), view: 'connected' }
  const first = upsert(upsert(connected, mira, []), visit, [])
  const db = upsert(first, bridge, [mira.id, visit.id])
  assert.match(suggestions(project(db), [])[0].reason, /Hidden algebra/)
  assert.deepEqual(suggestions(project({ ...db, included: [] }), []), [])
})

test('same-origin migration is read-only, v2 wins, and an unreadable v2 blocks fallback', () => {
  const storage = new Map<string, string>()
  const source = { getItem: (key: string) => storage.get(key) ?? null }
  const db = blank()
  assert.equal(legacy(source, db), null)
  storage.set('knowledge-os.workspace.v1', JSON.stringify(domain))
  assert.equal(legacy(source, db)?.library.view, 'domain')
  storage.set('knowledge-os.spaces.v2', JSON.stringify(math))
  const original = new Map(storage)
  assert.deepEqual(legacy(source, db), preview(math, db))
  assert.deepEqual(storage, original)
  for (const value of ['', '{', JSON.stringify(domain), JSON.stringify({ ...math, version: 4 })]) {
    storage.set('knowledge-os.spaces.v2', value)
    assert.throws(() => legacy(source, db))
    assert.equal(storage.get('knowledge-os.spaces.v2'), value)
  }
  assert.deepEqual(db, blank())
})

test('invalid and unsupported replacements reject without changing the working copy', () => {
  const db = memory(),
    original = structuredClone(db)
  const corrupt: unknown[] = [
    null,
    [],
    {},
    { version: 99 },
    { ...db, unsupported: true },
    { ...math, bridges: [['about', 'unknown']] },
    { ...math, bridges: [['about', 'mira']] },
    { ...math, included: ['missing'] },
    { ...math, view: 'other' },
    { ...math, domain: { ...domain, nodes: [...domain.nodes, domain.nodes[0]] } },
    { ...personal, workspace: 'connected' },
    {
      ...domain,
      links: [
        ['ml', 'gnn'],
        ['gnn', 'ml'],
      ],
    },
    { ...domain, nodes: [...domain.nodes, { ...domain.nodes[0], id: mira.id }] },
    { ...domain, links: [['ml', 'unknown']] },
    { ...domain, nodes: [{ ...domain.nodes[0], x: Infinity }] },
    { ...db, recent: { ...db.recent, personal: ['missing'] } },
    { ...db, edges: [...db.edges, { id: 'new', from: mira.id, to: visit.id }] },
    { ...db, collections: db.collections.map((c) => ({ ...c, color: 'invalid' })) },
    { ...db, options: { ...db.options, connected: { dots: [] } } },
  ]
  for (const fields of [
    { title: '   ' },
    { body: null },
    { tags: [42] },
    { tags: [' '] },
    { star: 0 },
    { date: '2019-02-29' },
    { date: '2018-04-31' },
    { updated: 'not-a-date' },
    { home: 'domain' },
    { c: 'missing' },
    { x: 0, y: NaN },
    { extra: 'unsupported' },
  ])
    corrupt.push({ ...db, notes: [mira, { ...visit, ...fields }] })
  for (const input of corrupt) assert.throws(() => preview(input, db))
  assert.deepEqual(db, original)
  const valid: Library = upsert(db, { ...visit, date: '2020-02-29' }, [mira.id])
  assert.equal(validate(valid).notes[1].date, '2020-02-29')
})

test('a dense shared tag yields bounded pages without dropping pairs or replaying earlier results', (t) => {
  const notes = Array.from({ length: 5000 }, (_, i) =>
    makeNote('n' + i, 'Entry ' + i, 'life', { tags: ['gallery'] }),
  )
  const scope = project({ ...blank(), notes })
  const first = suggestionPage(scope, [])
  assert.equal(first.items.length, 20)
  assert.equal(first.previous, undefined)
  assert.ok(first.next)
  const second = suggestionPage(scope, [], first.next)
  assert.equal(second.items.length, 20)
  assert.ok(second.next && second.previous)
  const both = [...first.items, ...second.items]
  assert.deepEqual(
    both.map((s) => s.to),
    notes.slice(1, 41).map((n) => n.id),
  )
  assert.ok(both.every((s) => s.from === 'n0' && s.reason === 'Shared tag #gallery'))
  assert.deepEqual(suggestionPage(scope, [], second.previous), first)
  t.diagnostic('5,000 synthetic notes, 12,497,500 possible pairs, 20 rows per page')
})

test('Discover pages preserve rank and complete evidence across groups in both directions', () => {
  const ids = [...'abcdefgh']
  const notes = ids.map((id, i) =>
    makeNote(id, id, 'life', { tags: i < 3 ? ['visit', 'art', 'ART'] : ['visit'] }),
  )
  notes.push(makeNote('hub', 'Excluded subject', 'math', { home: 'domain' }))
  const db = {
    ...blank(),
    view: 'connected',
    notes,
    edges: [
      ...['a', 'b', 'd'].map((to) => ({ id: 'link-' + to, from: 'hub', to })),
      { id: 'existing', from: 'f', to: 'e' },
    ],
    dismissed: ['g:h'],
  }
  const pages = [suggestionPage(db, db.dismissed, undefined, 3)]
  while (pages.at(-1)!.next) {
    assert.ok(pages.length < 9)
    const previous = pages.at(-1)!
    const page = suggestionPage(db, db.dismissed, previous.next, 3)
    assert.deepEqual(suggestionPage(db, db.dismissed, page.previous, 3), previous)
    pages.push(page)
  }
  const all = pages.flatMap((p) => p.items)
  const expected = ids
    .flatMap((a, i) => ids.slice(i + 1).map((b) => a + ':' + b))
    .filter((id) => !['e:f', 'g:h'].includes(id))
  assert.deepEqual(all.map((s) => s.id).sort(), expected)
  assert.equal(
    all[0].reason,
    'Shared tag #visit · Shared tag #art · Common neighbor Excluded subject',
  )
  assert.deepEqual(
    all.slice(0, 5).map((s) => s.id),
    ['a:b', 'a:c', 'a:d', 'b:c', 'b:d'],
  )
  const narrowed = { ...db, included: [] }
  const hidden = suggestionPage(narrowed, db.dismissed)
  assert.equal(hidden.items[0].reason, 'Shared tag #visit · Shared tag #art')
  assert.doesNotMatch(JSON.stringify(hidden), /Excluded subject|hub/)
})

// Deliberately enumerate every pair on a small graph. The insertion order
// here defines the tie-break independent of the paginated implementation.
function exhaustiveSuggestions(db: Library) {
  const { notes, edges } = project(db)
  const key = (a: string, b: string) => [a, b].sort().join(':')
  const skip = new Set([...db.dismissed, ...edges.map((e) => key(e.from, e.to))])
  const rows = new Map<string, { from: string; to: string; reasons: string[] }>()
  function collect(ids: string[], reason: string) {
    ids.forEach((from, i) => {
      for (const to of ids.slice(i + 1)) {
        const id = key(from, to)
        if (skip.has(id)) continue
        if (!rows.has(id)) rows.set(id, { from, to, reasons: [] })
        rows.get(id)!.reasons.push(reason)
      }
    })
  }
  const tags = new Set(notes.flatMap((n) => n.tags.map((tag) => tag.toLowerCase())))
  for (const tag of tags) {
    const matches = notes.filter((n) => n.tags.some((t) => t.toLowerCase() === tag))
    collect(
      matches.map((n) => n.id),
      'Shared tag #' + tag,
    )
  }
  const hubs = new Set(edges.flatMap((e) => [e.from, e.to]))
  for (const hub of hubs) {
    const ids = edges.flatMap((e) => (e.from === hub ? [e.to] : e.to === hub ? [e.from] : []))
    collect(ids, 'Common neighbor ' + notes.find((n) => n.id === hub)!.title)
  }
  return [...rows]
    .sort((a, b) => b[1].reasons.length - a[1].reasons.length)
    .map(([id, { from, to, reasons }]) => ({ id, from, to, reason: reasons.join(' · ') }))
}

test('sparse and dense discovery pages match exhaustive ranking, ties and explanations', () => {
  const fixture = syntheticLibrary(23)
  fixture.notes.forEach((n, i) => {
    n.tags = ['all', 'batch-' + Math.floor(i / 5)]
    if (i % 3 === 0) n.tags.push('ALL', 'other')
  })
  // Edge insertion order differs from note order. One overlapping hub is
  // excluded until Mathematics is added back to Connected.
  const connections = [
    ['mira', 'entry-18', 'entry-9', 'entry-12', 'entry-2', 'entry-4', 'entry-7'],
    ['entry-13', 'entry-3', 'entry-11', 'entry-18', 'entry-8'],
    ['hidden-math', 'entry-9', 'entry-18', 'entry-4', 'entry-6'],
  ]
  for (const [from, ...targets] of connections) {
    for (const to of targets) fixture.edges.push({ id: from + ':' + to, from, to })
  }
  for (const included of [['ml'], ['ml', 'math']]) {
    for (const graphOnly of [false, true]) {
      const db = validate({
        ...fixture,
        included,
        notes: graphOnly ? fixture.notes.map((n) => ({ ...n, tags: [] })) : fixture.notes,
        edges: graphOnly ? [...fixture.edges].reverse() : fixture.edges,
      })
      const initial = exhaustiveSuggestions(db)
      db.dismissed = [initial[0].id, initial[Math.floor(initial.length / 2)].id, initial.at(-1)!.id]
      const expected = exhaustiveSuggestions(db)
      assert.deepEqual(suggestions(db, db.dismissed), expected)
      for (const size of [1, 7, 20]) {
        let previous: ReturnType<typeof suggestionPage> | undefined
        for (let start = 0; start < expected.length; start += size) {
          const page = suggestionPage(db, db.dismissed, previous?.next, size)
          assert.deepEqual(page.items, expected.slice(start, start + size))
          assert.equal(!!page.next, start + size < expected.length)
          assert.equal(!!page.previous, start > 0)
          if (previous)
            assert.deepEqual(suggestionPage(db, db.dismissed, page.previous, size), previous)
          previous = page
        }
      }
    }
  }
})
