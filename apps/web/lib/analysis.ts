import type { Collection, Edge, Note, Projection } from './types'
import { visible } from './scope'

// Same English vocabulary and scoring rules as the browser reference.
export const personalSample =
  'Mira and I took our film cameras on a lake walk. The lake walk gave Mira an idea for a photo journal. We want to add old photographs to the photo journal.'
export const domainSample =
  'Graph neural networks use message passing to learn node embeddings. In protein classification, node embeddings capture the local structure of amino acids. Message passing connects amino acids through edges in a protein graph.'

const words = (s: string) => new Set(s.trim().split(/\s+/))
const stop = words(`
  a an the to from by with without of on in into onto for and but as or either nor if
  than so at is are be been was were being has have had having does do did doing this
  that these those there their theirs them they then though we us our you your its it
  his her he she who whom when where why which what whose how no yes not never yet any
  most more much many all few little some one two three several next such very while
  might may must shall will can could would should too also together through out down up
  over under among between after before during despite against above below until across
  each both about other another same different per via new often only even once just
  within well like whether thus because around including than using used based given
  e.g i.e etc example examples first second last way ways possible type types field branch class
  something nothing here there own every still need needs able already always made known called useful entire helped directly inspired
`)
const verbs = words(`
  allow apply associate become build call capture change classify combine come compare
  compose compute conduct connect consist contain create deal define depend describe
  design detect determine develop discover discuss enable encode enhance estimate
  evaluate examine exist explain explore extract find focus follow form gain generate
  get give go handle happen help identify improve include increase indicate infer
  influence interact involve keep know lead learn let look make
  move need obtain occur offer operate perform play predict present produce
  propose provide put read receive recognize reduce refer relate rely remain remember
  represent require result reveal run say see seem select send serve set share show
  solve store study support take teach tell tend train transform treat understand update
  use vary work write convert hold power focus imitate aggregate extend
`)
const forms = new Set(verbs)
for (const v of verbs) {
  forms.add(/(ch|sh|s|x|z|o)$/.test(v) ? v + 'es' : v.replace(/([^aeiou])y$/, '$1ie') + 's')
  forms.add(v.replace(/([^aeiou])y$/, '$1i').replace(/e$/, '') + 'ed')
  if (!/^(learn|train|build|study|read|write|teach|work|set|measure|form)$/.test(v))
    forms.add(v.replace(/e$/, '') + 'ing')
}
function singular(w: string) {
  if (w.length < 4 || /(?:ss|is|us|ics|ous|bayes|series|species)$/.test(w)) return w
  return w
    .replace(/ies$/, 'y')
    .replace(/(ss|ch|sh|x|z)es$/, '$1')
    .replace(/([^s])s$/, '$1')
}
const lower = (s: string) => s.toLowerCase().replace(/[’']s$/, '')
const key = (s: string) =>
  /^[A-Z]{2,}s$/.test(s) ? s.slice(0, -1).toLowerCase() : singular(lower(s))
const title = (s: string) => (/[A-Z]/.test(s) ? s : s[0].toUpperCase() + s.slice(1))

interface Candidate {
  label: string
  count: number
  ids: Set<number>
  hits: [number, number][]
  bounds: number
  size: number
}

function score(c: Candidate) {
  return (
    (1 + Math.log(c.count) + 0.8 * Math.log(c.ids.size)) *
    (1 + 0.22 * (c.size - 1)) *
    (0.12 + (0.88 * c.bounds) / c.count)
  )
}

export interface Analysis {
  nodes: { label: string; count: number; sentences: string[] }[]
  edges: { a: number; b: number; weight: number; sentences: string[] }[]
}

export function analyzeText(text: string, limit = 10): Analysis {
  const sentences = text
    .split(/\n+|(?<=[.!?。！？])\s+/u)
    .map((s) => s.trim())
    .filter(Boolean)
  const aliases = new Map<string, string>()
  const candidates = new Map<string, Candidate>()
  let offset = 0

  sentences.forEach((sentence, id) => {
    // Accept an acronym only after its expanded form in this source.
    const source = sentence.replace(
      /\(([A-Z]{2,3})s?\)/g,
      (match, acronym: string, index: number) => {
        const tail = sentence
          .slice(Math.max(0, index - 150), index)
          .trim()
          .split(/\s+/)
          .slice(-acronym.length)
        if (
          tail
            .map((w) => w[0])
            .join('')
            .toUpperCase() !== acronym
        )
          return match
        aliases.set(acronym.toLowerCase(), tail.map(key).join(' '))
        return ','
      },
    )
    let group: string[] = []
    function flush() {
      for (let i = 0; i < group.length; i++) {
        for (let n = 1; n <= 3 && i + n <= group.length; n++) {
          const phrase = group.slice(i, i + n)
          const label = phrase.map(title).join(' ')
          if (label.length > 54) break
          const raw = phrase.map(key).join(' ')
          const name = (/^[A-Z]{2,3}s?$/.test(label) && aliases.get(raw)) || raw
          let c = candidates.get(name)
          if (!c) {
            c = { label, count: 0, ids: new Set(), hits: [], bounds: 0, size: n }
            candidates.set(name, c)
          }
          c.count++
          c.ids.add(id)
          c.hits.push([offset + i, n])
          if (i === 0 && i + n === group.length) c.bounds++
          else if (group.length > 3 && (i === 0 || i + n === group.length)) c.bounds += 0.38
        }
      }
      offset += group.length
      group = []
    }
    for (const token of source.match(
      /[\p{L}\p{N}][\p{L}\p{N}\p{M}]*(?:[-’'.][\p{L}\p{N}]+)*(?:\+\+|#)?|[^\s]/gu,
    ) || []) {
      const w = lower(token)
      const verb = forms.has(w) || (/^(model|link|process|measure|mean)$/.test(w) && !group.length)
      if (
        w.length < 2 ||
        !/\p{L}/u.test(w) ||
        stop.has(w) ||
        /^(?!(family|assembly|supply|reply|fly|july)$).+ly$/.test(w) ||
        verb
      )
        flush()
      else group.push(token.replace(/[’']s$/i, ''))
    }
    flush()
  })

  // Suppress fragments that occur only inside higher-ranking phrases.
  const ranked = [...candidates.values()].sort((x, y) => score(y) - score(x))
  const taken = new Uint8Array(offset)
  const selected: Candidate[] = []
  for (const c of ranked) {
    if (selected.length >= limit) break
    if (!c.hits.some(([i, n]) => !taken.subarray(i, i + n).some(Boolean))) continue
    selected.push(c)
    for (const [i, n] of c.hits) taken.fill(1, i, i + n)
  }

  const nodes = selected.map(({ label, count, ids }) => ({
    label,
    count,
    sentences: [...new Set([...ids].map((i) => sentences[i]))].slice(0, 5),
  }))
  const edges: Analysis['edges'] = []
  for (const [a, first] of selected.entries()) {
    for (let b = a + 1; b < selected.length; b++) {
      const ids = [...selected[b].ids].filter((id) => first.ids.has(id))
      if (ids.length)
        edges.push({
          a,
          b,
          weight: ids.length,
          sentences: [...new Set(ids.map((id) => sentences[id]))],
        })
    }
  }
  return { nodes, edges }
}

export function conceptMatches(input: Projection, home: string, graph: Analysis) {
  const notes = visible(input).notes.filter((note) => note.home === home)
  return graph.nodes.map((node) =>
    notes.filter((note) => note.title.trim().toLowerCase() === node.label.toLowerCase()),
  )
}

export interface Choice {
  concepts: Set<number>
  links: Set<number>
  matches: Map<number, string>
}

// Resolve against the projection again at confirmation. Reuse matched notes by
// ID and keep their existing text and collection, even if the source differs.
export function acceptSelection(
  input: Projection,
  collection: Collection,
  graph: Analysis,
  choice: Choice,
) {
  const scope = visible(input)
  if (!scope.collections.some((c) => c.id === collection.id && c.home === collection.home)) {
    throw new Error('Choose a visible collection.')
  }
  const matches = conceptMatches(scope, collection.home, graph)
  const notes: Note[] = []
  const edges: Edge[] = []
  const ids = new Map<number, string>()
  const now = new Date().toISOString()
  graph.nodes.forEach(({ label, sentences }, index) => {
    if (!choice.concepts.has(index)) return
    const options = matches[index]
    if (options.length) {
      const note =
        options.length === 1 ? options[0] : options.find((n) => n.id === choice.matches.get(index))
      if (!note) throw new Error(`Choose a matching note for “${label}” or uncheck the concept.`)
      ids.set(index, note.id)
    } else {
      const id = crypto.randomUUID()
      notes.push({
        id,
        title: label,
        home: collection.home,
        c: collection.id,
        tags: ['extracted'],
        body: sentences.join('\n\n'),
        star: false,
        created: now,
        updated: now,
      })
      ids.set(index, id)
    }
  })
  graph.edges.forEach(({ a, b }, index) => {
    const from = ids.get(a)
    const to = ids.get(b)
    if (!choice.links.has(index) || !from || !to || from === to) return
    const exists = (edge: Edge) =>
      (edge.from === from && edge.to === to) || (edge.from === to && edge.to === from)
    if (!scope.edges.some(exists) && !edges.some(exists))
      edges.push({ id: crypto.randomUUID(), from, to })
  })
  return { notes, edges }
}
