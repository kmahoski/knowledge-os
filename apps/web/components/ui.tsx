import { useLayoutEffect, useRef, type ReactNode } from 'react'
import {
  UserRound,
  UsersRound,
  Camera,
  Heart,
  Lightbulb,
  Leaf,
  Folder,
  X,
  ChevronRight,
  Star,
} from 'lucide-react'
import type { Collection, Note, Projection } from '../lib/types'
import { edition } from '../lib/identity'

export function GroupIcon({ group, size = 18 }: { group?: Collection; size?: number }) {
  const icons = { UserRound, UsersRound, Camera, Heart, Lightbulb, Leaf }
  const Icon =
    group && Object.hasOwn(icons, group.icon) ? icons[group.icon as keyof typeof icons] : Folder
  return <Icon size={size} color={group?.color} aria-hidden="true" />
}

export function Modal({
  children,
  title,
  close,
  drawer = false,
}: {
  children: ReactNode
  title: string
  close: () => void
  drawer?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const opener = document.activeElement
    const el = ref.current!
    el.showModal()
    el.querySelector<HTMLElement>('[data-initial],input[aria-label="Title"]')?.focus()
    return () => {
      el.close()
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
    }
  }, [])
  return (
    <dialog
      aria-label={title}
      ref={ref}
      className={drawer ? 'drawer' : 'modal'}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="modal-body">
        {!drawer && (
          <div className="modal-title">
            <h2>{title}</h2>
            <button className="icon-btn" aria-label="Close dialog" onClick={close}>
              <X size={19} />
            </button>
          </div>
        )}
        {children}
      </div>
    </dialog>
  )
}

export function calendar(day?: string) {
  if (!day) return ''
  return new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(day + 'T00:00:00Z'),
  )
}

export function Row({
  note,
  scope,
  onSelect,
}: {
  note: Note
  scope: Projection
  onSelect: (id: string) => void
}) {
  const group = scope.collections.find((c) => c.id === note.c)
  return (
    <button className="note-row" onClick={() => onSelect(note.id)}>
      <GroupIcon group={group} size={21} />
      <span>
        <b>{note.title}</b>
        <small>
          {group?.name}
          {note.date && ' · ' + calendar(note.date)}
          {note.tags.map((t) => ' · #' + t)}
        </small>
        {note.body && <span className="excerpt">{note.body.slice(0, 200)}</span>}
      </span>
      {note.star && <Star size={16} className="gold" />}
      <ChevronRight size={16} />
    </button>
  )
}

export function download(label: string, data: unknown, extension = 'json') {
  const file = new Blob([typeof data === 'string' ? data : JSON.stringify(data, null, 2)], {
    type: extension === 'json' ? 'application/json' : 'text/markdown',
  })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = edition.replaceAll(' ', '-') + '-' + label + '.' + extension
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
