'use client'

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Bold, Check, Code, Heading2, Italic, Link2, List, Search, Star, X } from 'lucide-react'
import {
  describe,
  destination,
  neighbors,
  newMentions,
  resolveMentions,
  titleKey,
} from '../lib/links'
import type { Note, Projection } from '../lib/types'
import { visible } from '../lib/scope'
import Markdown from './Markdown'
import styles from './Editor.module.css'

interface Props {
  scope: Projection
  initial: Note
  prompt?: string
  onCancel: () => void
  onSave: (note: Note, linked: string[]) => Promise<void>
  onDirty?: (dirty: boolean) => void
}

const formats = [
  { icon: Bold, label: 'Bold', before: '**', text: 'Bold', after: '**' },
  { icon: Italic, label: 'Italic', before: '*', text: 'Italic', after: '*' },
  { icon: Heading2, label: 'Heading', before: '## ', text: 'Heading', after: '' },
  { icon: List, label: 'List', before: '- ', text: 'Item', after: '' },
  { icon: Code, label: 'Code', before: '`', text: 'Code', after: '`' },
  { icon: Link2, label: 'Insert wiki link', before: '[[', text: 'Note title', after: ']]' },
]

export default function Editor({
  scope: input,
  initial,
  prompt,
  onCancel,
  onSave,
  onDirty,
}: Props) {
  const scope = visible(input)
  const edited = scope.notes.find((n) => n.id === initial.id)
  const originalLinks = useMemo(() => neighbors(scope, initial.id), [scope, initial.id])
  const targets = useMemo(
    () => scope.notes.filter((n) => n.id !== initial.id),
    [scope.notes, initial.id],
  )
  const collections = edited
    ? scope.collections.filter((c) => c.home === initial.home)
    : scope.collections
  const connected = new Set(scope.collections.map((c) => c.home)).size > 1
  const [title, setTitle] = useState(initial.title)
  const [collectionId, setCollectionId] = useState(initial.c)
  const [date, setDate] = useState(initial.date ?? '')
  const [tags, setTags] = useState(initial.tags.join(', '))
  const [star, setStar] = useState(initial.star)
  const [body, setBody] = useState(initial.body)
  const [manual, setManual] = useState(originalLinks)
  const [picks, setPicks] = useState(new Map<string, string | null>())
  const [choosing, setChoosing] = useState(false)
  const [query, setQuery] = useState('')
  const [preview, setPreview] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const area = useRef<HTMLTextAreaElement>(null)
  const picker = useRef<HTMLButtonElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const alert = useRef<HTMLParagraphElement>(null)
  const mentions = useMemo(
    () => newMentions(body, edited?.body ?? '', targets),
    [body, edited?.body, targets],
  )
  const retained = new Set(targets.filter((n) => manual.has(n.id)).map((n) => n.id))
  const { linked, pending } = resolveMentions(retained, mentions, picks)
  const selected = targets.filter((n) => linked.has(n.id))
  const dirty =
    title !== initial.title ||
    collectionId !== initial.c ||
    date !== (initial.date ?? '') ||
    tags !== initial.tags.join(', ') ||
    star !== initial.star ||
    body !== initial.body ||
    linked.size !== originalLinks.size ||
    selected.some((n) => !originalLinks.has(n.id))

  useEffect(() => {
    onDirty?.(dirty)
  }, [onDirty, dirty])
  useEffect(() => {
    if (error) alert.current?.focus()
  }, [error])
  useEffect(() => {
    if (choosing) search.current?.focus()
  }, [choosing])

  function toggle(note: Note) {
    const next = new Set(manual)
    const active = linked.has(note.id)
    if (active) next.delete(note.id)
    else next.add(note.id)
    setManual(next)
    const key = titleKey(note.title)
    if (
      mentions.some((m) => m.key === key) &&
      (!active || !picks.get(key) || picks.get(key) === note.id)
    ) {
      setPicks(new Map(picks).set(key, active ? null : note.id))
    }
  }

  function format({ before, text, after }: (typeof formats)[number]) {
    const textarea = area.current
    if (!textarea) return
    const { selectionStart: start, selectionEnd: end } = textarea
    const prefix = !after && start && body[start - 1] !== '\n' ? '\n' + before : before
    const value = body.slice(start, end) || text
    setBody(body.slice(0, start) + prefix + value + after + body.slice(end))
    textarea.focus()
    requestAnimationFrame(() => {
      const cursor = start + prefix.length
      textarea.setSelectionRange(cursor, cursor + value.length)
    })
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    const collection = collections.find((c) => c.id === collectionId)
    if (!title.trim()) return setError('Give this note a title.')
    if (!collection) return setError('Choose a collection for this note.')
    if (pending.length)
      return setError('Choose a note for each matching title or keep the words as text.')
    const splitTags =
      tags === initial.tags.join(', ')
        ? initial.tags
        : [
            ...new Set(
              tags
                .split(',')
                .map((tag) => tag.trim().replace(/^#/, '').trim())
                .filter(Boolean),
            ),
          ]
    const note: Note = {
      ...initial,
      title: title === initial.title ? title : title.trim(),
      body,
      star,
      c: collection.id,
      home: collection.home,
      tags: splitTags,
      updated: new Date().toISOString(),
    }
    if (date) note.date = date
    else delete note.date
    setSaving(true)
    setError('')
    try {
      await onSave(note, [...linked])
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : 'Save failed. Your draft is still here. Try again.',
      )
    } finally {
      setSaving(false)
    }
  }

  const results = useMemo(() => {
    if (!choosing) return []
    const term = query.trim().toLowerCase()
    return targets.filter(
      (n) =>
        !term || [n.title, describe(n, scope), ...n.tags].join(' ').toLowerCase().includes(term),
    )
  }, [choosing, query, targets, scope])
  const duplicates = useMemo(() => {
    const counts = new Map<string, number>()
    for (const n of targets) counts.set(titleKey(n.title), (counts.get(titleKey(n.title)) ?? 0) + 1)
    return counts
  }, [targets])

  return (
    <form
      className={styles.form}
      onSubmit={save}
      onKeyDown={(event) => {
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
          event.preventDefault()
          event.currentTarget.requestSubmit()
        }
      }}
    >
      <div className={styles.row}>
        <input
          className={styles.title}
          aria-label="Title"
          placeholder="Note title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
          autoFocus
        />
        <button
          className={styles.icon}
          type="button"
          aria-label="Star note"
          aria-pressed={star}
          title={star ? 'Unstar note' : 'Star note'}
          onClick={() => setStar(!star)}
        >
          <Star size={19} fill={star ? 'currentColor' : 'none'} />
        </button>
      </div>
      <div className={styles.fields}>
        <label>
          Collection
          <select
            value={collectionId}
            onChange={(e) => setCollectionId(e.target.value)}
            aria-label="Collection"
          >
            {collections.map((c) => (
              <option key={c.id} value={c.id}>
                {connected ? destination(c) : c.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Event date
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className={styles.tagField}>
          Tags
          <input
            placeholder="Comma separated"
            value={tags}
            onChange={(e) => setTags(e.target.value)}
          />
        </label>
      </div>
      {prompt && <p className={styles.prompt}>{prompt}</p>}
      <div className={styles.editBox}>
        <div className={styles.toolbar} role="group" aria-label="Markdown formatting">
          {!preview &&
            formats.map((item) => (
              <button
                className={styles.icon}
                type="button"
                key={item.label}
                aria-label={item.label}
                title={item.label}
                onClick={() => format(item)}
              >
                <item.icon size={16} />
              </button>
            ))}
          <button className={styles.text} type="button" onClick={() => setPreview(!preview)}>
            {preview ? 'Write' : 'Preview'}
          </button>
        </div>
        {preview ? (
          <div className={styles.preview}>
            {body ? (
              <Markdown
                body={body}
                scope={scope}
                note={initial}
                onSelect={() => {}}
                preview={linked}
              />
            ) : (
              <span className={styles.hint}>Write something to see it here.</span>
            )}
          </div>
        ) : (
          <textarea
            ref={area}
            aria-label="Note body"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Write in Markdown. Use [[Note title]] to connect a note."
            rows={6}
            onKeyDown={(event) => {
              if (!event.metaKey && !event.ctrlKey) return
              const key = event.key.toLowerCase()
              if (key !== 'b' && key !== 'i') return
              event.preventDefault()
              format(formats[key === 'b' ? 0 : 1])
            }}
          />
        )}
      </div>
      {mentions.map(({ key, label, matches }) =>
        matches.length > 1 ? (
          <label key={key}>
            Which note should [[{label}]] link to?
            <select
              value={picks.has(key) ? (picks.get(key) ?? 'none:') : ''}
              onChange={(e) =>
                setPicks(
                  new Map(picks).set(key, e.target.value === 'none:' ? null : e.target.value),
                )
              }
            >
              <option value="" disabled>
                Choose a match
              </option>
              {matches.map((n) => (
                <option key={n.id} value={n.id}>
                  {describe(n, scope)} · {n.id.slice(0, 8)}
                </option>
              ))}
              <option value="none:">Keep as text</option>
            </select>
          </label>
        ) : (
          !matches.length && (
            <p key={key} className={styles.hint}>
              No match for [[{label}]]. It will stay as text.
            </p>
          )
        ),
      )}
      <div className={styles.linkArea}>
        <div className={styles.row}>
          <strong>
            Connections <span className={styles.count}>{linked.size}</span>
          </strong>
          <button
            ref={picker}
            type="button"
            className={styles.text}
            aria-expanded={choosing}
            onClick={() => setChoosing(!choosing)}
          >
            {choosing ? <Check size={16} /> : <Link2 size={16} />}{' '}
            {choosing ? 'Done' : 'Link notes'}
          </button>
        </div>
        {selected.length > 0 && (
          <div className={styles.chips}>
            {selected.map((n) => (
              <button
                key={n.id}
                type="button"
                aria-label={'Remove link to ' + n.title}
                title={describe(n, scope)}
                onClick={() => toggle(n)}
              >
                {n.title}
                <X size={13} />
              </button>
            ))}
          </div>
        )}
        {choosing && (
          <div
            onKeyDown={(e) => {
              if (e.key !== 'Escape') return
              e.stopPropagation()
              e.preventDefault()
              setChoosing(false)
              picker.current?.focus()
            }}
          >
            <div className={styles.search}>
              <Search size={16} />
              <input
                ref={search}
                type="search"
                placeholder="Find notes to connect"
                aria-label="Find notes to connect"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.preventDefault()
                }}
              />
            </div>
            <div className={styles.results}>
              {results.map((n) => {
                const detail = describe(n, scope)
                const extra =
                  (duplicates.get(titleKey(n.title)) ?? 0) > 1
                    ? detail + ' · ' + n.id.slice(0, 8)
                    : ''
                return (
                  <label key={n.id}>
                    <input
                      type="checkbox"
                      checked={linked.has(n.id)}
                      aria-label={extra ? n.title + ' · ' + extra : n.title}
                      onChange={() => toggle(n)}
                    />
                    <span>
                      {n.title}
                      <small>{extra || detail}</small>
                    </span>
                  </label>
                )
              })}
              {!results.length && (
                <p className={styles.hint}>
                  {targets.length
                    ? 'No notes match this search.'
                    : 'Create another note in this workspace to start linking.'}
                </p>
              )}
            </div>
          </div>
        )}
      </div>
      {error && (
        <p ref={alert} role="alert" tabIndex={-1} className={styles.error}>
          {error}
        </p>
      )}
      <div className={styles.actions}>
        <button className={styles.secondary} type="button" onClick={onCancel} disabled={saving}>
          Cancel
        </button>
        <button className={styles.primary} type="submit" disabled={saving}>
          {saving ? 'Saving…' : 'Save note'}
        </button>
      </div>
    </form>
  )
}
