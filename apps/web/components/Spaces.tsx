import { useState } from 'react'
import { UserRound, GraduationCap, Blend, Check, ChevronRight, Settings2 } from 'lucide-react'
import type { Library, Collection } from '../lib/types'

export const spaces = [
  {
    id: 'personal',
    title: 'Personal',
    Icon: UserRound,
    about: 'Your life, memories, people and ideas',
  },
  {
    id: 'domain',
    title: 'Domain Knowledge',
    Icon: GraduationCap,
    about: 'Your subjects and study notes',
  },
  {
    id: 'connected',
    title: 'Connected',
    Icon: Blend,
    about: 'Personal plus the subjects you choose',
  },
]
export function Spaces({
  db,
  choose,
  domains,
  examples,
}: {
  db: Library
  choose: (view: string) => void
  domains: () => void
  examples: (home: string) => void
}) {
  return (
    <div className="stack">
      {spaces.map(({ id, title, Icon, about }) => (
        <button
          key={id}
          aria-label={title}
          className="choice"
          aria-pressed={db.view === id}
          onClick={() => choose(id)}
        >
          <Icon />
          <span>
            <b>{title}</b>
            <small>{about}</small>
          </span>
          {id === db.view ? <Check /> : <ChevronRight />}
        </button>
      ))}
      <button className="btn" onClick={domains}>
        <Settings2 />
        Choose domains
      </button>
      <hr />
      <h3>Fictional examples</h3>
      <p className="hint">
        Hide Personal examples at any time. Edited examples stay in your library. Subject examples
        load separately.
      </p>
      <div className="actions">
        <button className="btn" onClick={() => examples('personal')}>
          {db.examples ? 'Hide Personal examples' : 'Show Personal examples'}
        </button>
        {!db.options.domain.samplesLoaded && (
          <button className="btn" onClick={() => examples('domain')}>
            Load subject examples
          </button>
        )}
      </div>
    </div>
  )
}

export function Domains({ db, apply }: { db: Library; apply: (ids: string[]) => void }) {
  const [ids, setIds] = useState(db.included)
  const subjects = db.collections.filter((c) => c.home === 'domain')
  return (
    <div className="stack">
      <p>
        Personal is always included. Removing a subject hides its notes and links until you include
        it again.
      </p>
      <div className="line">
        <button className="text-btn" onClick={() => setIds(subjects.map((c) => c.id))}>
          Select all
        </button>
        <button className="text-btn" onClick={() => setIds([])}>
          Clear selection
        </button>
      </div>
      {subjects.map((c) => (
        <label key={c.id} className="checkline">
          <input
            type="checkbox"
            checked={ids.includes(c.id)}
            onChange={(e) =>
              setIds(e.target.checked ? [...ids, c.id] : ids.filter((x) => x !== c.id))
            }
          />
          {c.name}
        </label>
      ))}
      <button className="btn primary" onClick={() => apply(ids)}>
        Apply selection
      </button>
    </div>
  )
}

export function CollectionForm({
  db,
  initial,
  save,
}: {
  db: Library
  initial?: Collection
  save: (group: Collection) => void
}) {
  const [name, setName] = useState(initial?.name ?? '')
  const [home, setHome] = useState(
    initial?.home ?? (db.view === 'connected' ? 'personal' : db.view),
  )
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault()
        if (name.trim())
          save({
            ...(initial ?? { home, id: crypto.randomUUID(), icon: 'Folder', color: '#6852eb' }),
            name: name.trim(),
          })
      }}
    >
      <label>
        Name
        <input required data-initial value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      {!initial && db.view === 'connected' && (
        <label>
          Workspace
          <select value={home} onChange={(e) => setHome(e.target.value)}>
            <option value="personal">Personal</option>
            <option value="domain">Domain Knowledge</option>
          </select>
        </label>
      )}
      <button className="btn primary" disabled={!name.trim()}>
        Save collection
      </button>
    </form>
  )
}
