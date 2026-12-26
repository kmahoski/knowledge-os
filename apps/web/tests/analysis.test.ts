import assert from 'node:assert/strict'
import test from 'node:test'
import { fromMarkdown } from 'mdast-util-from-markdown'
import {
  acceptSelection,
  analyzeText,
  conceptMatches,
  domainSample,
  personalSample,
  type Analysis,
  type Choice,
} from '../lib/analysis'
import { linkedTitles, neighbors, newMentions, renderWiki, resolveMentions } from '../lib/links'
import { addExamples, blank, project } from '../lib/core'
import { validate } from '../lib/interchange'
import type { Note } from '../lib/types'

const chooseAll = (graph: Analysis): Choice => ({
  concepts: new Set(graph.nodes.keys()),
  links: new Set(graph.edges.keys()),
  matches: new Map(),
})

test('both local examples keep the reference phrases and evidence for every suggested link', () => {
  for (const [text, nodes, edges] of [
    [personalSample, 9, 18],
    [domainSample, 8, 15],
  ] as const) {
    const graph = analyzeText(text)
    assert.deepEqual(analyzeText(text), graph)
    assert.equal(graph.nodes.length, nodes)
    assert.equal(graph.edges.length, edges)
    for (const edge of graph.edges) {
      assert.ok(edge.a < edge.b && edge.weight > 0)
      assert.ok(edge.sentences.length)
      for (const sentence of edge.sentences) {
        assert.ok(text.includes(sentence))
        assert.ok(graph.nodes[edge.a].sentences.includes(sentence))
        assert.ok(graph.nodes[edge.b].sentences.includes(sentence))
      }
    }
  }
  assert.deepEqual(analyzeText('   and the with  '), { nodes: [], edges: [] })
  assert.deepEqual(analyzeText(''), { nodes: [], edges: [] })
})

test('the domain example reuses two notes by ID, accepts six and never creates reversed duplicate links', () => {
  const db = { ...addExamples(blank(), 'domain'), view: 'domain' }
  const scoped = project(db)
  const graph = analyzeText(domainSample)
  const choice = chooseAll(graph)
  const original = structuredClone(scoped)
  const selected = acceptSelection(scoped, scoped.collections[0], graph, choice)
  assert.equal(selected.notes.length, 6)
  assert.ok(selected.edges.some((e) => [e.from, e.to].includes('gnn')))
  assert.ok(selected.edges.some((e) => [e.from, e.to].includes('proteins')))
  assert.deepEqual(scoped, original)
  const saved = validate({
    ...db,
    notes: [...db.notes, ...selected.notes],
    edges: [...db.edges, ...selected.edges],
  })
  const reopened = project(saved)
  reopened.edges = reopened.edges.map((e) => ({ id: e.id, from: e.to, to: e.from }))
  assert.deepEqual(acceptSelection(reopened, reopened.collections[0], graph, choice), {
    notes: [],
    edges: [],
  })
})

test('skipped concepts and suggestions produce no accidental connections or edits', () => {
  const scope = project(blank())
  const graph = analyzeText(personalSample)
  const choice = chooseAll(graph)
  const mira = graph.nodes.findIndex((n) => n.label === 'Mira')
  choice.concepts.delete(mira)
  const skip = graph.edges.findIndex((e) => e.a !== mira && e.b !== mira)
  choice.links.delete(skip)
  const { notes, edges } = acceptSelection(scope, scope.collections[0], graph, choice)
  assert.equal(notes.length, graph.nodes.length - 1)
  assert.ok(!notes.some((n) => n.title === 'Mira'))
  assert.equal(edges.length, graph.edges.filter((e) => e.a !== mira && e.b !== mira).length - 1)
  for (const { from, to } of edges) {
    const title = (id: string) => notes.find((n) => n.id === id)?.title
    assert.ok(title(from) && title(to))
    const { a, b } = graph.edges[skip]
    assert.notDeepEqual([title(from), title(to)], [graph.nodes[a].label, graph.nodes[b].label])
  }
  choice.links.clear()
  assert.equal(acceptSelection(scope, scope.collections[0], graph, choice).edges.length, 0)
  assert.equal(scope.notes.length, 0)
  assert.equal(scope.edges.length, 0)
})

const now = '2026-12-23T09:00:00.000Z'
const mira: Note = {
  id: 'mira',
  home: 'personal',
  c: 'people',
  title: 'Mira',
  body: '',
  tags: [],
  star: false,
  created: now,
  updated: now,
}
const other: Note = { ...mira, id: 'mira-domain', home: 'domain', c: 'math' }
const same: Note = { ...mira, id: 'mira-other' }

test('phrase matching is scoped to the selected home and ambiguous names need a deliberate choice', () => {
  const scope = project({ ...blank(), notes: [mira, same, other] }, 'connected')
  const graph = analyzeText(personalSample)
  const i = graph.nodes.findIndex((n) => n.label === 'Mira')
  const people = scope.collections.find((c) => c.id === 'people')!
  assert.deepEqual(conceptMatches(scope, 'personal', graph)[i], [mira, same])
  assert.deepEqual(conceptMatches(scope, 'domain', graph)[i], [other])
  const choice = chooseAll(graph)
  choice.matches.set(i, other.id)
  assert.throws(() => acceptSelection(scope, people, graph, choice), /Choose a matching note/)
  choice.matches.set(i, same.id)
  const selected = acceptSelection(scope, people, graph, choice)
  assert.ok(selected.edges.some((e) => [e.from, e.to].includes(same.id)))
  assert.ok(
    selected.edges.every(
      (e) => ![mira.id, other.id].includes(e.from) && ![mira.id, other.id].includes(e.to),
    ),
  )
})

test('wiki links respect scope, ignore code and ordinary URLs, and do not silently relink edited prose', () => {
  const markdown =
    'I went with **[[Mira]]**. \n\n`[[Code]]` [See [[Example]]](https://example.com).\n\n```\n[[Fence]]\n```'
  const refs = newMentions(markdown, '', [mira, other])
  assert.equal(refs.length, 1)
  assert.equal(refs[0].label, 'Mira')
  const ambiguous = resolveMentions(new Set(), refs, new Map())
  assert.deepEqual(ambiguous.pending, ['Mira'])
  assert.deepEqual([...ambiguous.linked], [])
  assert.deepEqual(
    [...resolveMentions(new Set(), refs, new Map([['mira', other.id]])).linked],
    [other.id],
  )
  assert.deepEqual([...resolveMentions(new Set(), refs, new Map([['mira', null]])).linked], [])
  const visible = newMentions(markdown, '', [mira])
  assert.deepEqual(
    [...resolveMentions(new Set(['music']), visible, new Map()).linked],
    ['music', mira.id],
  )
  assert.deepEqual(newMentions(markdown + ' Our first visit.', markdown, [mira, other]), [])
  assert.deepEqual(
    [...resolveMentions(new Set(), newMentions(markdown, '', []), new Map()).linked],
    [],
  )
})

test('unlinked, renamed and ambiguous titles stay literal while both directions use stable IDs', () => {
  const scoped = {
    collections: [],
    notes: [mira, same, other],
    edges: [
      { id: 'a', from: mira.id, to: same.id },
      { id: 'b', from: other.id, to: mira.id },
    ],
  }
  assert.deepEqual([...neighbors(scoped, mira.id)], [same.id, other.id])
  const body = 'I went with [[Mira]].'
  for (const targets of [[], [{ ...mira, title: 'Mira Park' }], [mira, other]]) {
    const parsed = fromMarkdown(body)
    renderWiki(linkedTitles(targets))()(parsed)
    assert.deepEqual(parsed, fromMarkdown(body))
  }
  const parsed = fromMarkdown(body)
  renderWiki(linkedTitles([mira]))()(parsed)
  const paragraph = parsed.children[0]
  assert.ok(paragraph.type === 'paragraph')
  const reference = paragraph.children[1]
  assert.ok(reference.type === 'link' && reference.url === '#note-mira')
})

test('wider library inputs cannot uncover hidden endpoints in the editor or phrase review', () => {
  const db = {
    ...blank(),
    view: 'connected',
    included: [],
    notes: [mira, other],
    edges: [{ id: 'hidden', from: mira.id, to: other.id }],
  }
  const graph = analyzeText(personalSample)
  assert.equal(neighbors(db, mira.id).size, 0)
  assert.deepEqual(conceptMatches(db, 'domain', graph).flat(), [])
  const excluded = db.collections.find((c) => c.id === 'math')!
  assert.throws(() => acceptSelection(db, excluded, graph, chooseAll(graph)), /visible collection/)
})
