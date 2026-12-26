import {
  BookOpen,
  Pencil,
  Star,
  Trash2,
  X,
  ArrowDownLeft,
  ArrowUpRight,
  Unlink,
  CalendarDays,
  Folder,
} from 'lucide-react'
import type { Note, Projection } from '../lib/types'
import { calendar, GroupIcon } from './ui'

export default function Inspector({
  scope,
  note,
  read,
  edit,
  toggle,
  remove,
  select,
  disconnect,
  tag,
  close,
}: {
  scope: Projection
  note: Note
  read: () => void
  edit: () => void
  toggle: () => void
  remove: () => void
  select: (id: string) => void
  disconnect: (id: string) => void
  tag: (tag: string) => void
  close: () => void
}) {
  const group = scope.collections.find((c) => c.id === note.c)!
  const neighbors = new Map(scope.notes.map((n) => [n.id, n]))
  const incoming = scope.edges.filter((e) => e.to === note.id)
  const outgoing = scope.edges.filter((e) => e.from === note.id)
  return (
    <aside className="inspector" aria-label="Note inspector">
      <div className="inspect-body">
        <div className="tools">
          <span className="symbol" style={{ backgroundColor: group.color + '1a' }}>
            <GroupIcon group={group} size={23} />
          </span>
          <button
            aria-label={note.star ? 'Unstar note' : 'Star note'}
            aria-pressed={note.star}
            className="icon-btn"
            onClick={toggle}
          >
            <Star className={note.star ? 'gold' : ''} />
          </button>
          <button aria-label="Move to Trash" className="icon-btn" onClick={remove}>
            <Trash2 />
          </button>
          <button aria-label="Close inspector" className="icon-btn" onClick={close}>
            <X />
          </button>
        </div>
        <h2>{note.title}</h2>
        <div className="meta">
          <Folder size={15} color={group.color} />
          {group.name} {note.example && <small>Example</small>}
        </div>
        {note.date && (
          <div className="meta">
            <CalendarDays size={15} />
            {calendar(note.date)}
          </div>
        )}
        {note.body && <p className="summary">{note.body.split('\n\n')[0]}</p>}
        {note.tags.length > 0 && (
          <div className="tag-list">
            {note.tags.map((t, i) => (
              <button key={i} onClick={() => tag(t)}>
                #{t}
              </button>
            ))}
          </div>
        )}
        <div className="actions">
          <button className="btn" onClick={read}>
            <BookOpen />
            Open Note
          </button>
          <button className="btn" onClick={edit}>
            <Pencil />
            Edit
          </button>
        </div>
      </div>
      {[incoming, outgoing].map((edges, i) => (
        <section key={i}>
          <h3>
            {i ? 'Outgoing links' : 'Backlinks'} <small>{edges.length}</small>
          </h3>
          {edges.map((e) => {
            const other = neighbors.get(i ? e.to : e.from)!
            return (
              <div className="neighbor" key={e.id}>
                <button onClick={() => select(other.id)}>
                  {i ? <ArrowUpRight /> : <ArrowDownLeft />}
                  <span>{other.title}</span>
                  {other.home !== note.home && <small>Cross-link</small>}
                </button>
                <button
                  className="icon-btn"
                  aria-label={'Unlink ' + other.title}
                  onClick={() => disconnect(e.id)}
                >
                  <Unlink />
                </button>
              </div>
            )
          })}
        </section>
      ))}
      <button className="text-btn" onClick={edit}>
        Manage connections
      </button>
    </aside>
  )
}
