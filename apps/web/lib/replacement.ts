import type { Collection, Edge, Library, Note } from './types'

/**
 * The active view and example visibility are single values. Included
 * subjects and dismissed suggestions use set membership. Each view owns
 * keyed options and an ordered list of recent visits. Order refers only
 * to the relative positions of collections retained by the replacement.
 */
export type ReplacementSetting =
  'view' | 'included' | 'examples' | 'options' | 'recent' | 'dismissed' | 'order'

// Validated records here have scalar fields or ordered string lists (tags
// and recent visits). Field order in a JSON object has no significance.
function sameRecord<T extends object>(a: T, b: T) {
  if (a === b) return true
  const keys = Object.keys(a) as (keyof T)[]
  if (keys.length !== Object.keys(b).length) return false
  for (const key of keys) {
    if (!Object.hasOwn(b, key)) return false
    const left = a[key]
    const right = b[key]
    if (left === right) continue
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false
    if (left.some((value, i) => value !== right[i])) return false
  }
  return true
}

function countChanges<T extends Collection | Note | Edge>(before: T[], after: T[]) {
  const unmatched = new Map<string, T>()
  for (const row of before) unmatched.set(row.id, row)
  let added = 0
  let changed = 0
  for (const row of after) {
    const previous = unmatched.get(row.id)
    if (!previous) {
      added++
      continue
    }
    if (!sameRecord(previous, row)) changed++
    unmatched.delete(row.id)
  }
  return { added, changed, removed: unmatched.size }
}

function sameMembers(before: string[], after: string[]) {
  // Validation has already rejected duplicate IDs within either list.
  if (before.length !== after.length) return false
  const members = new Set(before)
  return after.every((id) => members.has(id))
}

function sameOptions(before: Library['options'], after: Library['options']) {
  const views = Object.keys(before)
  return (
    views.length === Object.keys(after).length &&
    views.every((view) => Object.hasOwn(after, view) && sameRecord(before[view], after[view]))
  )
}

// Inserting or removing a collection can shift many positions. Report an
// order change only if two retained collections switch relative positions.
function sameOrder(before: Collection[], after: Collection[]) {
  const positions = new Map(before.map((collection, i) => [collection.id, i]))
  let last = -1
  for (const { id } of after) {
    const index = positions.get(id)
    if (index === undefined) continue
    if (index < last) return false
    last = index
  }
  return true
}

// Compare complete validated data with the merged replacement, including
// hidden records. Return only totals and the changed groups in display order.
// Local transaction generations and note/edge array order are immaterial.
export function replacementImpact(before: Library, after: Library) {
  const settings: ReplacementSetting[] = []
  if (before.view !== after.view) settings.push('view')
  if (!sameMembers(before.included, after.included)) settings.push('included')
  if (before.examples !== after.examples) settings.push('examples')
  if (!sameOptions(before.options, after.options)) settings.push('options')
  if (!sameRecord(before.recent, after.recent)) settings.push('recent')
  if (!sameMembers(before.dismissed, after.dismissed)) settings.push('dismissed')
  if (!sameOrder(before.collections, after.collections)) settings.push('order')
  return {
    notes: countChanges(before.notes, after.notes),
    edges: countChanges(before.edges, after.edges),
    collections: countChanges(before.collections, after.collections),
    settings,
  }
}
