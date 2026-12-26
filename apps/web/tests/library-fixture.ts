import { blank } from '../lib/core'
import type { Library, Note } from '../lib/types'

const time = '2026-01-01T12:00:00.000Z'
const groups = ['life', 'ideas', 'about', 'tastes', 'people', 'memories']

// count is the number visible in Connected. No note has saved coordinates.
// The excluded note also matches the museum query so a scope leak is measurable.
export function syntheticLibrary(count: number): Library {
  if (!Number.isSafeInteger(count) || count < 2) throw new RangeError('Fixture needs two notes')
  const db = blank()
  db.view = 'connected'
  db.included = ['ml']
  const defaults = { created: time, updated: time, star: false, home: 'personal' }
  const visit: Note = {
    ...defaults,
    id: 'museum',
    title: 'Museum Visit',
    c: 'memories',
    date: '2018-04-12',
    body: 'I visited the gallery with [[Mira]].',
    tags: ['gallery'],
    star: true,
  }
  db.notes.push(
    {
      ...defaults,
      id: 'mira',
      title: 'Mira',
      c: 'people',
      body: 'Gallery friend.',
      tags: ['gallery'],
    },
    visit,
  )
  for (let i = 2; i < count; i++) {
    const domain = i % 8 === 0
    db.notes.push({
      ...defaults,
      id: 'entry-' + i,
      title: 'Field note ' + i,
      home: domain ? 'domain' : 'personal',
      c: domain ? 'ml' : groups[i % groups.length],
      body: 'A synthetic observation from notebook ' + Math.floor(i / 10) + ', page ' + i + '.',
      tags: ['series-' + Math.floor(i / 10)],
      star: i % 17 === 0,
    })
  }
  for (let i = 1; i < count; i++) {
    db.edges.push({ id: 'chain-' + i, from: db.notes[i].id, to: db.notes[i - 1].id })
  }
  db.notes.push({
    ...visit,
    id: 'hidden-math',
    home: 'domain',
    c: 'math',
    title: 'Museum Visit Geometry',
    body: 'Excluded geometry notebook.',
    tags: ['excluded-math'],
  })
  db.edges.push({ id: 'hidden-link', from: 'museum', to: 'hidden-math' })
  return db
}
