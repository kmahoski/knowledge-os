import {
  memo,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from 'react'
import { Search, Link2, X, RotateCcw, Pencil, ChevronLeft, ChevronRight } from 'lucide-react'
import type { Library, Projection, Note } from '../lib/types'
import {
  metadata,
  search,
  suggestionPage,
  trash,
  type Suggestion,
  type SuggestionCursor,
} from '../lib/core'
import { visible } from '../lib/scope'
import { Row, calendar } from './ui'

export type Page =
  | 'Knowledge Graph'
  | 'All Notes'
  | 'Timeline'
  | 'Starred'
  | 'Recent'
  | 'Discover'
  | 'Trash'
  | 'Collection'
type ListProps = { scope: Projection; select: (id: string) => void }

const pageSize = 50
const pageStart = (index: number) => Math.floor(Math.max(0, index) / pageSize) * pageSize
const NoteRow = memo(Row)

function step(event: KeyboardEvent, index: number, total: number, move: (index: number) => void) {
  if (!total || event.nativeEvent.isComposing) return
  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
  event.preventDefault()
  move((index + (event.key === 'ArrowUp' ? -1 : 1) + total) % total)
}

function ResultPages({
  total,
  start,
  move,
}: {
  total: number
  start: number
  move: (index: number) => void
}) {
  const end = Math.min(start + pageSize, total)
  return (
    <div className="result-pages">
      <p role="status" className="hint">
        {total} {total === 1 ? 'result' : 'results'}
        {total > pageSize && ' · ' + (start + 1) + '–' + end}
      </p>
      {total > pageSize && (
        <nav aria-label="Result pages">
          <button
            className="btn"
            aria-label="Previous results"
            disabled={!start}
            onClick={() => move(start - pageSize)}
          >
            <ChevronLeft />
            <span>Previous</span>
          </button>
          <button
            className="btn"
            aria-label="Next results"
            disabled={end === total}
            onClick={() => move(end)}
          >
            <span>Next</span>
            <ChevronRight />
          </button>
        </nav>
      )}
    </div>
  )
}

export function Palette({ scope: input, select }: ListProps) {
  const scope = useMemo(() => visible(input), [input])
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const searchBox = useRef<HTMLInputElement>(null)
  const activeRow = useRef<HTMLDivElement>(null)
  const results = useMemo(() => search(scope, query), [scope, query])
  const active = Math.min(index, results.length - 1)
  const start = pageStart(active)

  // Wait until the new page is mounted. Keep typing focus in the search box.
  useLayoutEffect(() => {
    activeRow.current?.scrollIntoView({ block: 'nearest' })
  }, [active, query])

  function move(next: number) {
    setIndex(next)
    searchBox.current?.focus({ preventScroll: true })
  }

  return (
    <div className="palette">
      <label className="query">
        <Search size={17} />
        <input
          ref={searchBox}
          data-initial
          aria-label="Search notes"
          aria-controls="search-results"
          aria-describedby="search-help"
          placeholder="Title, text, #tag or year"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setIndex(0)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing && results[active]) {
              e.preventDefault()
              select(results[active].id)
            } else step(e, active, results.length, move)
          }}
        />
      </label>
      <ResultPages total={results.length} start={start} move={move} />
      <div className="palette-results" id="search-results">
        {results.slice(start, start + pageSize).map((n, i) => {
          const position = start + i
          const current = position === active
          return (
            <div
              key={n.id}
              id={'match-' + position}
              ref={current ? activeRow : null}
              aria-current={current || undefined}
              className={current ? 'highlight' : ''}
              onFocus={() => setIndex(position)}
              onKeyDown={(e) => step(e, position, results.length, move)}
            >
              <NoteRow note={n} scope={scope} onSelect={select} />
            </div>
          )
        })}
      </div>
      <p id="search-help" className="hint">
        ↑ ↓ to browse · Enter to open · Esc to close
      </p>
      <span className="active-result" aria-live="polite" aria-atomic="true">
        {results[active] && active + 1 + ' of ' + results.length + ', ' + results[active].title}
      </span>
    </div>
  )
}

export function recentNotes(db: Library, scope: Projection) {
  const byId = new Map(scope.notes.map((n) => [n.id, n]))
  return db.recent[db.view].flatMap((id) => byId.get(id) ?? [])
}

type Respond = (suggestion: Suggestion, accept: boolean) => void

function Discover({ scope, select, db, respond }: ListProps & { db: Library; respond: Respond }) {
  const heading = useRef<HTMLHeadingElement>(null)
  const [position, setPosition] = useState<{
    cursor: SuggestionCursor
    page: number
    generation: number
    view: string
  }>()
  // A changed workspace, link or dismissal can alter both rank and membership.
  // Recalculate from the top instead of reusing offsets from a previous index.
  const current =
    position?.generation === db.generation && position.view === db.view ? position : undefined
  const page = current?.page ?? 1
  const projected = visible(scope)
  const { items, previous, next } = suggestionPage(projected, db.dismissed, current?.cursor)
  const titles = new Map(projected.notes.map((n) => [n.id, n.title]))
  function move(cursor?: SuggestionCursor) {
    if (!cursor) return
    setPosition({
      cursor,
      page: page + (cursor.reverse ? -1 : 1),
      generation: db.generation,
      view: db.view,
    })
    heading.current?.focus()
  }
  function review(suggestion: Suggestion, accept: boolean) {
    respond(suggestion, accept)
    heading.current?.focus()
  }

  return (
    <section className="browse">
      <h2 ref={heading} tabIndex={-1}>
        Suggested connections
      </h2>
      <p className="hint">
        Based on shared tags and notes you’ve linked. Only you can add a connection.
      </p>
      {(previous || next) && (
        <nav aria-label="Suggestion pages" className="actions">
          <button
            className="btn"
            aria-label="Previous suggestions"
            disabled={!previous}
            onClick={() => move(previous)}
          >
            Previous
          </button>
          <span role="status" className="hint">
            Page {page}
          </span>
          <button
            className="btn"
            aria-label="Next suggestions"
            disabled={!next}
            onClick={() => move(next)}
          >
            Next
          </button>
        </nav>
      )}
      {!items.length && <p>No suggestions yet. Try adding a shared tag to two notes.</p>}
      {items.map((s) => (
        <article className="suggestion" key={s.id}>
          <h3>
            {[s.from, s.to].map((id, i) => (
              <span key={id}>
                {i === 1 && ' ↔ '}
                <button onClick={() => select(id)}>{titles.get(id)}</button>
              </span>
            ))}
          </h3>
          <p>{s.reason}</p>
          <div className="actions">
            <button className="btn" onClick={() => review(s, true)}>
              <Link2 /> Connect
            </button>
            <button className="btn" onClick={() => review(s, false)}>
              <X />
              Dismiss
            </button>
          </div>
        </article>
      ))}
    </section>
  )
}

type BrowseProps = ListProps & {
  page: Page
  db: Library
  collection: string
  tag: string
  rename: () => void
  restore: (note: Note) => void
  respond: Respond
}

export default function Browse(props: BrowseProps) {
  const { scope, select, page, db, respond } = props
  if (page === 'Discover')
    return <Discover scope={scope} select={select} db={db} respond={respond} />
  return <NoteList {...props} />
}

function NoteList({
  scope: input,
  select,
  page,
  db,
  collection,
  tag,
  rename,
  restore,
}: BrowseProps) {
  const scope = useMemo(() => visible(input), [input])
  const [year, setYear] = useState('')
  const [group, setGroup] = useState(page === 'Collection' ? collection : '')
  const [filter, setFilter] = useState(tag)
  const [query, setQuery] = useState('')
  const [since, setSince] = useState('')
  const [until, setUntil] = useState('')
  const [target, setTarget] = useState<{ index: number }>()
  const activeRow = useRef<HTMLDivElement>(null)
  const timeline = page === 'Timeline'
  const years = useMemo(
    () =>
      timeline
        ? [...new Set(scope.notes.flatMap((n) => (n.date ? [n.date.slice(0, 4)] : [])))]
            .sort()
            .reverse()
        : [],
    [scope, timeline],
  )
  const tagOptions = useMemo(
    () =>
      [...metadata(scope).tags].map(([t, total]) => (
        <option key={t} value={t}>
          #{t} ({total})
        </option>
      )),
    [scope],
  )
  const matches = useMemo(() => {
    if (page === 'Trash') return trash(db)
    if (page === 'Recent') return search({ ...scope, notes: recentNotes(db, scope) }, query)
    return search(scope, query)
  }, [db, page, scope, query])
  const rows = useMemo(() => {
    const filtered = matches.filter(
      (n) =>
        (page !== 'Starred' || n.star) &&
        (!group || n.c === group) &&
        (!filter || n.tags.includes(filter)) &&
        (!timeline || (n.date && n.date.startsWith(year))) &&
        (!since || (n.date && n.date >= since)) &&
        (!until || (n.date && n.date <= until)),
    )
    if (page !== 'Recent')
      filtered.sort((a, b) =>
        timeline ? b.date!.localeCompare(a.date!) : Date.parse(b.updated) - Date.parse(a.updated),
      )
    return filtered
  }, [matches, page, group, filter, timeline, year, since, until])

  const active = Math.min(target?.index ?? 0, rows.length - 1)
  const start = pageStart(active)
  const shown = rows.slice(start, start + pageSize)
  function move(index: number) {
    setTarget({ index })
  }
  useLayoutEffect(() => {
    if (target) activeRow.current?.querySelector('button')?.focus()
  }, [target])
  function update(set: (value: string) => void) {
    return (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      setTarget(undefined)
      set(e.target.value)
    }
  }

  return (
    <section className="browse">
      <div className="line">
        <h2>
          {page === 'Collection' ? scope.collections.find((c) => c.id === group)?.name : page}
        </h2>
        {page === 'Collection' && (
          <button className="btn" onClick={rename}>
            <Pencil />
            Rename
          </button>
        )}
      </div>
      {page === 'Trash' ? (
        <p className="hint">
          Trashed notes and their connections stay on this device until restored or replaced by an
          import. Clearing site data permanently erases local notes.
        </p>
      ) : (
        <div className="filters">
          <input
            aria-label="Filter notes"
            placeholder="Filter notes…"
            value={query}
            onChange={update(setQuery)}
            onKeyDown={(e) => step(e, e.key === 'ArrowUp' ? 0 : -1, rows.length, move)}
          />
          {timeline && (
            <select aria-label="Year" value={year} onChange={update(setYear)}>
              <option value="">All years</option>
              {years.map((y) => (
                <option key={y}>{y}</option>
              ))}
            </select>
          )}
          {page !== 'Collection' && (
            <select aria-label="Filter by collection" value={group} onChange={update(setGroup)}>
              <option value="">All collections</option>
              {scope.collections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
          <select aria-label="Filter by tag" value={filter} onChange={update(setFilter)}>
            <option value="">All tags</option>
            {tagOptions}
          </select>
          <details>
            <summary>Event dates</summary>
            <div className="filters">
              <label>
                From <input type="date" value={since} onChange={update(setSince)} />
              </label>
              <label>
                To <input type="date" value={until} onChange={update(setUntil)} />
              </label>
            </div>
          </details>
        </div>
      )}
      <ResultPages total={rows.length} start={start} move={move} />
      {!rows.length && (
        <p className="hint">
          {timeline ? 'Notes with an event date appear here.' : 'No notes in this view.'}
        </p>
      )}
      {shown.map((n, i) => (
        <div
          key={n.id}
          ref={start + i === active ? activeRow : null}
          onKeyDown={(e) => step(e, start + i, rows.length, move)}
        >
          {page === 'Trash' ? (
            <div className="line trash-row">
              <span>
                {n.title}
                <small>{calendar(n.date)}</small>
              </span>
              <button className="btn" onClick={() => restore(n)}>
                <RotateCcw />
                Restore
              </button>
            </div>
          ) : (
            <>
              {timeline && shown[i - 1]?.date?.slice(0, 4) !== n.date?.slice(0, 4) && (
                <h3 className="year">{n.date!.slice(0, 4)}</h3>
              )}
              <NoteRow note={n} scope={scope} onSelect={select} />
            </>
          )}
        </div>
      ))}
    </section>
  )
}
