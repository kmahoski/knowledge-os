import { fromMarkdown } from 'mdast-util-from-markdown'
import type { Nodes, PhrasingContent, Root } from 'mdast'
import type { Collection, Note, Projection } from './types'
import { visible } from './scope'

export function destination(collection: Collection) {
  const home =
    collection.home === 'personal'
      ? 'Personal'
      : collection.home === 'domain'
        ? 'Domain Knowledge'
        : collection.home
  return `${home} · ${collection.name}`
}

export function describe(note: Note, scope: Projection) {
  const collection = visible(scope).collections.find((c) => c.id === note.c)
  return collection ? destination(collection) : note.home
}

export function neighbors(scope: Projection, id: string) {
  const ids = new Set<string>()
  for (const { from, to } of visible(scope).edges) {
    if (from === id) ids.add(to)
    if (to === id) ids.add(from)
  }
  return ids
}

export const titleKey = (title: string) => title.trim().toLowerCase()

// Called with the current linked notes only. A literal wiki label cannot
// resolve an excluded, disconnected or ambiguously named target.
export function linkedTitles(notes: Note[]) {
  const map = new Map<string, string | null>()
  for (const note of notes) {
    const key = titleKey(note.title)
    map.set(key, map.has(key) ? null : note.id)
  }
  return map
}

// Use the same Markdown tree for editing and reading. Code, raw markup and
// ordinary links are opaque so a pasted example cannot silently create edges.
function walk(node: Nodes, visit: (label: string) => string | undefined) {
  if (!('children' in node) || node.type === 'link' || node.type === 'linkReference') return
  for (const child of node.children) walk(child, visit)
  if (
    node.type !== 'paragraph' &&
    node.type !== 'heading' &&
    node.type !== 'strong' &&
    node.type !== 'emphasis'
  )
    return
  node.children = node.children.flatMap((child): PhrasingContent[] => {
    if (child.type !== 'text') return [child]
    const parts: PhrasingContent[] = []
    let offset = 0
    for (const match of child.value.matchAll(/\[\[([^\]\n]+)\]\]/g)) {
      const label = match[1].trim()
      if (!label) continue
      const id = visit(label)
      if (!id) continue
      if (match.index > offset)
        parts.push({ type: 'text', value: child.value.slice(offset, match.index) })
      parts.push({ type: 'link', url: '#note-' + id, children: [{ type: 'text', value: label }] })
      offset = match.index + match[0].length
    }
    if (!parts.length) return [child]
    if (offset < child.value.length) parts.push({ type: 'text', value: child.value.slice(offset) })
    return parts
  })
}

export function renderWiki(titles: Map<string, string | null>) {
  return () => (tree: Root) => walk(tree, (label) => titles.get(titleKey(label)) ?? undefined)
}

function names(markdown: string) {
  const result = new Map<string, string>()
  if (markdown.includes('[['))
    walk(fromMarkdown(markdown), (label) => {
      result.set(titleKey(label), label)
      return undefined
    })
  return result
}

// Treat unchanged prose as prose. Removing an edge, editing another field
// and saving must not resurrect a link or attach a different same-title note.
export function newMentions(body: string, original: string, targets: Note[]) {
  if (!body.includes('[[') || original === body) return []
  const added = names(body)
  for (const name of names(original).keys()) added.delete(name)
  const byTitle = new Map<string, Note[]>()
  for (const note of targets) {
    const key = titleKey(note.title)
    if (!added.has(key)) continue
    if (!byTitle.has(key)) byTitle.set(key, [])
    byTitle.get(key)!.push(note)
  }
  return Array.from(added, ([key, label]) => ({ key, label, matches: byTitle.get(key) ?? [] }))
}

export function resolveMentions(
  manual: Set<string>,
  mentions: ReturnType<typeof newMentions>,
  picks: Map<string, string | null>,
) {
  const linked = new Set(manual)
  const pending: string[] = []
  for (const { key, matches, label } of mentions) {
    const pick = picks.get(key)
    if (pick === null || !matches.length) continue
    if (pick === undefined && matches.length === 1) linked.add(matches[0].id)
    else if (pick && matches.some((n) => n.id === pick)) linked.add(pick)
    else pending.push(label)
  }
  return { linked, pending }
}
