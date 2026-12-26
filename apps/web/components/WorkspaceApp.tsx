'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDownUp,
  CalendarDays,
  ChevronDown,
  Clock3,
  Compass,
  Feather,
  FileText,
  Menu,
  PanelLeft,
  Plus,
  Search,
  Settings,
  Star,
  Trash2,
  WandSparkles,
  Waypoints,
  X,
  ChevronsUpDown,
  BookOpen,
} from 'lucide-react'
import type { Library, Note } from '../lib/types'
import { edition } from '../lib/identity'
import { addExamples, link, metadata, project, setTrash, trash, unlink } from '../lib/core'
import { legacy, markdown } from '../lib/interchange'
import {
  commit,
  commitEntry,
  load,
  recover,
  rememberVisit,
  Conflict,
  type Change,
} from '../lib/storage'
import Graph from './Graph'
import Editor from './Editor'
import Markdown from './Markdown'
import TextGraph from './TextGraph'
import Inspector from './Inspector'
import Browse, { Palette, recentNotes, type Page } from './Browse'
import { GroupIcon, Modal, download, calendar } from './ui'
import { Reflect, Empty } from './Capture'
import { spaces, Spaces, Domains, CollectionForm } from './Spaces'
import Files, { type Review } from './Files'

type Start = { db: Library; review?: Review; warning?: string }
const home = 'Knowledge Graph'
const nav = [
  [home, Waypoints],
  ['All Notes', FileText],
  ['Timeline', CalendarDays],
  ['Starred', Star],
  ['Discover', Compass],
  ['Recent', Clock3],
] as const
type Dialog =
  | 'Search'
  | 'Reflect'
  | 'Switch workspace'
  | 'Choose domains'
  | 'New Note'
  | 'Edit note'
  | 'Open Note'
  | 'Import & Export'
  | 'Text to Graph'
  | 'Settings'
  | 'New collection'
  | 'Rename collection'
  | 'Navigation'

export default function WorkspaceApp() {
  const [start, setStart] = useState<Start>()
  const [error, setError] = useState('')
  useEffect(() => {
    let live = true
    load()
      .then((db) => {
        if (!live) return
        if (db.generation === 0) {
          try {
            const review = legacy(localStorage, db)
            if (review) return setStart({ db, review })
          } catch {
            return setStart({
              db,
              warning:
                'Earlier browser data could not be read. The source is untouched. Choose a valid backup in Import & Export, or dismiss to start separately.',
            })
          }
        }
        setStart({ db })
      })
      .catch(() => {
        if (live)
          setError(
            'Your local library could not be opened. Check browser storage access or try the previous working copy.',
          )
      })
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator)
      navigator.serviceWorker.register('/sw.js').catch(() => {
        if (live) setError('Offline launch is unavailable. Reconnect and reload to retry.')
      })
    return () => {
      live = false
    }
  }, [])
  if (!start)
    return (
      <main className="boot">
        <h1>{edition}</h1>
        {!error ? (
          <p role="status">Opening local library…</p>
        ) : (
          <>
            <p role="alert">{error}</p>
            <button className="btn" onClick={() => location.reload()}>
              Retry
            </button>
            <button
              className="btn"
              onClick={async () => {
                if (
                  !confirm(
                    'Restore the previous working copy? The unreadable copy will be kept on this device.',
                  )
                )
                  return
                try {
                  await recover()
                  location.reload()
                } catch {
                  setError(
                    'Recovery could not complete. Leave site data intact, check available space and retry.',
                  )
                }
              }}
            >
              Recover previous copy
            </button>
          </>
        )}
      </main>
    )
  return <Shell start={start} offlineWarning={error} />
}

function withRecent(db: Library, id: string) {
  return {
    ...db,
    recent: { ...db.recent, [db.view]: [id, ...db.recent[db.view].filter((x) => x !== id)] },
  }
}

function Shell({ start, offlineWarning }: { start: Start; offlineWarning: string }) {
  const [db, setDb] = useState(start.db)
  const [page, setPage] = useState<Page>(home)
  const [selected, setSelected] = useState<string | null>(null)
  const [collection, setCollection] = useState('')
  const [filterTag, setFilterTag] = useState('')
  const [collapsed, setCollapsed] = useState(false)
  const [solo, setSolo] = useState(false)
  const [review, setReview] = useState(start.review)
  const [dialog, setDialog] = useState<Dialog | null>(start.review ? 'Import & Export' : null)
  const [draft, setDraft] = useState<Note>()
  const [prompt, setPrompt] = useState('')
  const [error, setError] = useState(start.warning || '')
  const [failedDraft, setFailedDraft] = useState<Note>()
  const [undoId, setUndoId] = useState('')
  const [saving, setSaving] = useState(false)
  const dirty = useRef(false)
  const writing = useRef(false)
  const scope = useMemo(() => project(db), [db])
  const totals = useMemo(() => metadata(scope), [scope])
  const active = scope.notes.find((n) => n.id === selected)
  const current = spaces.find((s) => s.id === db.view)!
  const group = scope.collections.find((c) => c.id === collection)
  const personal = db.view === 'personal' || db.view === 'connected'
  const title = page === 'Collection' ? group?.name : page
  const recent = recentNotes(db, scope)
  const options = db.options[db.view]
  const undo = undoId && trash(db).find((n) => n.id === undoId)

  useEffect(() => {
    document.title = title + ' · ' + edition
  }, [title])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (dialog || e.defaultPrevented) return
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setDialog('Search')
      } else if (e.key === 'Escape' && !solo) setSelected(null)
    }
    function warn(e: BeforeUnloadEvent) {
      if (dirty.current) {
        e.preventDefault()
        e.returnValue = true
      }
    }
    window.addEventListener('keydown', key)
    window.addEventListener('beforeunload', warn)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('beforeunload', warn)
    }
  }, [dialog, solo])

  function clear() {
    dirty.current = false
    setDialog(null)
    setReview(undefined)
    setFailedDraft(undefined)
    setDraft(undefined)
  }
  function close() {
    if (writing.current || (dirty.current && !confirm('Discard your unsaved draft?'))) return
    clear()
  }
  function navigate(next: Page, c = '', tag = '') {
    clear()
    setPage(next)
    setCollection(c)
    setFilterTag(tag)
    setSelected(null)
    setSolo(false)
  }
  function inspect(id: string | null) {
    navigate(home)
    setSelected(id)
    if (id && scope.notes.some((n) => n.id === id)) {
      const viewed = withRecent(db, id)
      setDb((previous) => (previous.generation === db.generation ? viewed : previous))
      void rememberVisit(viewed).catch(() =>
        setError('Recent notes could not be saved. Check browser storage.'),
      )
    }
  }
  function create(c?: string, question = '', title = '', body = '') {
    const destination =
      scope.collections.find((g) => g.id === (c || group?.id)) ?? scope.collections[0]
    const now = new Date().toISOString()
    setDraft({
      id: crypto.randomUUID(),
      title,
      body,
      c: destination.id,
      home: destination.home,
      created: now,
      updated: now,
      tags: [],
      star: false,
    })
    setPrompt(question)
    setDialog('New Note')
  }
  function edit(note: Note) {
    setPrompt('')
    setDraft(note)
    setDialog('Edit note')
  }
  function write(next: Library, change?: Change) {
    return persist(() => commit(db.generation, next, change))
  }
  async function persist(submit: () => Promise<Library>) {
    if (writing.current) throw new Error('Saving another change. Try again shortly.')
    writing.current = true
    setSaving(true)
    try {
      const saved = await submit()
      setDb(saved)
      setError('')
      setUndoId('')
      return saved
    } catch (e) {
      if (e instanceof Conflict) throw e
      if (e instanceof DOMException)
        throw new Error(
          'Could not save. Check available device storage and retry. Keep a copy of unsaved work.',
        )
      throw e
    } finally {
      writing.current = false
      setSaving(false)
    }
  }
  function action(next: () => Library, done?: (db: Library) => void) {
    try {
      void write(next())
        .then(done)
        .catch((e) => setError(e.message))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to make that change.')
    }
  }
  function switchTo(view: string, included = db.included) {
    action(
      () => ({ ...db, view, included }),
      () => navigate(home),
    )
  }
  function examples(workspace: string) {
    const hide = workspace === 'personal' && db.examples
    action(
      () => (hide ? { ...db, examples: false } : addExamples(db, workspace)),
      (saved) => {
        const id = workspace === 'personal' ? 'about' : 'ml'
        navigate(home)
        if (!hide && project(saved).notes.some((n) => n.id === id)) setSelected(id)
      },
    )
  }
  function restoreNote(note: Note) {
    action(
      () => setTrash(db, note.id, false),
      () => inspect(note.id),
    )
  }
  const message = error || offlineWarning
  const warning = message && (
    <div className="warning" role="alert">
      <span>{message}</span>
      <button className="text-btn" onClick={() => location.reload()}>
        Reload
      </button>
      {error && (
        <button className="icon-btn" aria-label="Dismiss" onClick={() => setError('')}>
          <X />
        </button>
      )}
    </div>
  )
  const sidebar = (
    <div className="side">
      <div className="brand">
        <button onClick={() => navigate(home)}>
          <span className="brand-mark" />
          {edition}
        </button>
        {dialog === 'Navigation' && (
          <button className="icon-btn" aria-label="Close navigation" onClick={close}>
            <X />
          </button>
        )}
      </div>
      <div className="side-scroll">
        <button className="quick" aria-label="Search" onClick={() => setDialog('Search')}>
          <Search />
          Search<kbd>⌘ K</kbd>
        </button>
        <nav aria-label="Overview">
          {nav.map(([label, Icon]) => (
            <button
              key={label}
              className="nav"
              aria-label={label}
              aria-current={page === label ? 'page' : undefined}
              onClick={() => navigate(label)}
            >
              <Icon />
              {label}
              {label === 'All Notes' && <small>{scope.notes.length}</small>}
            </button>
          ))}
        </nav>
        <div className="side-group">
          <div className="side-label">
            Collections
            <button
              className="icon-btn"
              aria-label="New collection"
              onClick={() => setDialog('New collection')}
            >
              <Plus />
            </button>
          </div>
          {scope.collections.map((c) => (
            <button
              key={c.id}
              className="nav group"
              aria-current={page === 'Collection' && collection === c.id ? 'page' : undefined}
              onClick={() => navigate('Collection', c.id)}
            >
              <GroupIcon group={c} />
              <span>{c.name}</span>
              <small>{totals.collections.get(c.id)}</small>
            </button>
          ))}
        </div>
        {recent.length > 0 && (
          <div className="side-group">
            <div className="side-label">Recent notes</div>
            {recent.slice(0, 3).map((n) => (
              <button key={n.id} className="nav group" onClick={() => inspect(n.id)}>
                <FileText />
                <span>{n.title}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="bottom-tools">
        <button className="nav" onClick={() => setDialog('Text to Graph')}>
          <WandSparkles />
          Text to Graph
        </button>
        <button className="nav" onClick={() => setDialog('Import & Export')}>
          <ArrowDownUp />
          Import &amp; Export
        </button>
        <button
          className="nav"
          aria-current={page === 'Trash' ? 'page' : undefined}
          onClick={() => navigate('Trash')}
        >
          <Trash2 />
          Trash
        </button>
      </div>
      <div className="account">
        <span className="avatar">LP</span>
        <span>
          Local Profile
          <small>{saving ? 'Saving…' : error ? 'Check changes' : 'Saved locally'}</small>
        </span>
        <button className="icon-btn" aria-label="Settings" onClick={() => setDialog('Settings')}>
          <Settings />
        </button>
      </div>
    </div>
  )

  return (
    <div className={'shell' + (collapsed ? ' collapsed' : '') + (solo ? ' solo' : '')}>
      {!solo && (
        <aside className="sidebar" aria-label="Sidebar">
          {sidebar}
        </aside>
      )}
      <div className="workspace">
        {!solo && (
          <header className="top" aria-label={edition}>
            <button
              className="icon-btn"
              aria-label="Toggle navigation"
              onClick={() =>
                matchMedia('(max-width: 960px)').matches
                  ? setDialog('Navigation')
                  : setCollapsed(!collapsed)
              }
            >
              <Menu className="narrow" />
              <PanelLeft className="wide" />
            </button>
            <span className="divider" />
            <button
              className="switcher"
              aria-label={'Switch workspace, ' + current.title}
              onClick={() => setDialog('Switch workspace')}
            >
              <current.Icon />
              <span>
                <small className="compact-brand">{edition}</small>
                {current.title}
              </span>
              <ChevronDown />
            </button>
            <span className="slash">/</span>
            <h1>{title}</h1>
            <div className="top-actions">
              {db.view === 'connected' && (
                <button
                  className="btn"
                  aria-label="Choose domains"
                  onClick={() => setDialog('Choose domains')}
                >
                  <ChevronsUpDown />
                  <span>Domains</span>
                </button>
              )}
              <button
                className="icon-btn narrow"
                aria-label="Search"
                onClick={() => setDialog('Search')}
              >
                <Search />
              </button>
              {personal && (
                <button className="btn" aria-label="Reflect" onClick={() => setDialog('Reflect')}>
                  <Feather />
                  <span>Reflect</span>
                </button>
              )}
              <button className="btn primary" aria-label="New Note" onClick={() => create()}>
                <Plus />
                <span>New Note</span>
              </button>
            </div>
          </header>
        )}
        {!dialog && warning}
        <main className="surface">
          {page === home ? (
            <div className="graph-area">
              {scope.notes.length ? (
                <Graph
                  key={db.view}
                  scope={scope}
                  selected={active?.id ?? null}
                  onSelect={inspect}
                  focusMode={solo}
                  onFocusMode={setSolo}
                  canMove={db.view !== 'connected'}
                  onMove={(id, x, y) =>
                    action(() => ({
                      ...db,
                      notes: db.notes.map((n) => (n.id === id ? { ...n, x, y } : n)),
                    }))
                  }
                  onList={() => navigate('All Notes')}
                  options={options}
                  onOptions={(values) =>
                    action(() => ({
                      ...db,
                      options: { ...db.options, [db.view]: { ...options, ...values } },
                    }))
                  }
                />
              ) : (
                <Empty
                  scope={scope}
                  create={create}
                  view={db.view}
                  reflect={() => setDialog('Reflect')}
                  examples={() => examples(personal ? 'personal' : 'domain')}
                />
              )}
            </div>
          ) : (
            <Browse
              key={page + collection + filterTag}
              page={page}
              scope={scope}
              db={db}
              select={inspect}
              collection={collection}
              tag={filterTag}
              rename={() => setDialog('Rename collection')}
              restore={restoreNote}
              respond={(s, accept) =>
                action(() =>
                  accept ? link(db, s.from, s.to) : { ...db, dismissed: [...db.dismissed, s.id] },
                )
              }
            />
          )}
          {!solo && active && (
            <Inspector
              key={active.id}
              scope={scope}
              note={active}
              edit={() => edit(active)}
              read={() => setDialog('Open Note')}
              toggle={() =>
                action(() => ({
                  ...db,
                  notes: db.notes.map((n) =>
                    n.id === active.id ? { ...n, star: !n.star, example: false } : n,
                  ),
                }))
              }
              remove={() =>
                action(
                  () => setTrash(db, active.id, true),
                  () => {
                    setUndoId(active.id)
                    setSelected(null)
                  },
                )
              }
              select={inspect}
              close={() => setSelected(null)}
              tag={(t) => navigate('All Notes', '', t)}
              disconnect={(id) => action(() => unlink(db, id))}
            />
          )}
          {undo && (
            <div className="toast" role="status">
              Moved to Trash <button onClick={() => restoreNote(undo)}>Undo</button>
              <button aria-label="Dismiss" onClick={() => setUndoId('')}>
                <X />
              </button>
            </div>
          )}
        </main>
      </div>
      {dialog && (
        <Modal
          key={dialog}
          title={dialog === 'Open Note' && active ? active.title : dialog}
          drawer={dialog === 'Navigation'}
          close={close}
        >
          {dialog === 'Navigation' && sidebar}
          {dialog === 'Reflect' && <Reflect scope={scope} create={create} />}
          {dialog === 'Search' && <Palette scope={scope} select={inspect} />}
          {dialog === 'Switch workspace' && (
            <Spaces
              db={db}
              choose={switchTo}
              domains={() => setDialog('Choose domains')}
              examples={examples}
            />
          )}
          {dialog === 'Choose domains' && (
            <Domains db={db} apply={(ids) => switchTo('connected', ids)} />
          )}
          {(dialog === 'Edit note' || dialog === 'New Note') && draft && (
            <>
              <Editor
                scope={scope}
                initial={draft}
                prompt={prompt}
                onCancel={close}
                onDirty={(value) => {
                  dirty.current = value
                }}
                onSave={async (note, linked) => {
                  try {
                    await persist(() => commitEntry(db, note, linked))
                    navigate(home)
                    setSelected(note.id)
                  } catch (e) {
                    setFailedDraft(note)
                    throw e
                  }
                }}
              />
              {failedDraft && (
                <div className="actions">
                  <button
                    className="btn"
                    onClick={() =>
                      download('draft', '# ' + failedDraft.title + '\n\n' + failedDraft.body, 'md')
                    }
                  >
                    Download unsaved draft
                  </button>
                  <button className="text-btn" onClick={() => location.reload()}>
                    Reload saved library
                  </button>
                </div>
              )}
            </>
          )}
          {dialog === 'Open Note' && active && (
            <div className="stack">
              <small>
                {active.date && 'Event ' + calendar(active.date) + ' · '}Created{' '}
                {new Date(active.created).toLocaleDateString()} · Edited{' '}
                {new Date(active.updated).toLocaleDateString()}
              </small>
              <Markdown body={active.body} scope={scope} note={active} onSelect={inspect} />
              <div className="actions">
                <button className="btn primary" onClick={() => edit(active)}>
                  Edit note
                </button>
                <button
                  className="btn"
                  onClick={() =>
                    download(
                      'selected',
                      markdown({ collections: scope.collections, notes: [active], edges: [] }),
                      'md',
                    )
                  }
                >
                  Export note
                </button>
              </div>
            </div>
          )}
          {dialog === 'Text to Graph' && (
            <TextGraph
              scope={scope}
              onCancel={close}
              onDirty={(value) => {
                dirty.current = value
              }}
              onSave={async (notes, edges) => {
                await write({
                  ...db,
                  notes: [...db.notes, ...notes],
                  edges: [...db.edges, ...edges],
                })
                navigate(home)
              }}
            />
          )}
          {dialog === 'Import & Export' && (
            <Files
              db={db}
              scope={scope}
              initial={review}
              close={close}
              draft={(title, body) => create(undefined, '', title, body)}
              apply={async (r) => {
                await write(r.library, { kind: r.undo ? 'undo-import' : 'import' })
                navigate(home)
              }}
            />
          )}
          {(dialog === 'New collection' || dialog === 'Rename collection') && (
            <CollectionForm
              db={db}
              initial={dialog === 'Rename collection' ? group : undefined}
              save={(next) => {
                const add = dialog === 'New collection'
                action(
                  () => ({
                    ...db,
                    collections: add
                      ? [...db.collections, next]
                      : db.collections.map((c) => (c.id === next.id ? next : c)),
                    included:
                      add && next.home === 'domain' && db.view === 'connected'
                        ? [...db.included, next.id]
                        : db.included,
                  }),
                  () => navigate('Collection', next.id),
                )
              }}
            />
          )}
          {dialog === 'Settings' && (
            <div className="stack">
              <h3>{edition}</h3>
              <p>
                This library lives in this browser on this device. Your storage limit depends on
                free space and browser settings. Clearing site data erases the library.
              </p>
              <p>Local storage and exports are unencrypted. Keep regular backups somewhere safe.</p>
              <div className="actions">
                <button className="btn" onClick={() => setDialog('Switch workspace')}>
                  Workspaces &amp; examples
                </button>
                <button className="btn" onClick={() => setDialog('Import & Export')}>
                  Import &amp; Export
                </button>
              </div>
              <hr />
              <h3>
                <BookOpen size={18} /> Help
              </h3>
              <p>
                Press ⌘ K or Ctrl K to search. Use ↑ and ↓ to choose a note and Enter to open it.
                Escape closes the inspector. All Notes lists the same entries as the graph.
              </p>
              <p>
                Open a note and choose Edit to link another note. Use [[title]] in your writing or
                select Link notes. Dates in Timeline refer to events, independent of your edits.
              </p>
            </div>
          )}
          {warning}
        </Modal>
      )}
    </div>
  )
}
