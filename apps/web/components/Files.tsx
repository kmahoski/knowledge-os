import { useLayoutEffect, useRef, useState } from 'react'
import { FileText, Download, Undo2 } from 'lucide-react'
import type { Library, Projection } from '../lib/types'
import { scopedExport, markdown } from '../lib/interchange'
import { reviewFile } from '../lib/file-review'
import { localProposal, type Review, type Proposal, type Summary } from '../lib/review-data'
import { priorImport } from '../lib/storage'
import { download } from './ui'

export type { Review }
type Operation = { file: File } | { confirm: Proposal } | 'undo'
const checking = 'Reading and checking file…'

const settingLabels = {
  view: 'the active workspace',
  included: 'included subjects',
  examples: 'example visibility',
  options: 'view preferences',
  recent: 'recent notes',
  dismissed: 'dismissed suggestions',
  order: 'collection order',
}
const list = new Intl.ListFormat('en')

function Impact({ impact }: { impact: Summary }) {
  const { notes, edges, collections, settings } = impact
  const rows = [
    ['Notes', notes],
    ['Connections', edges],
    ['Collections', collections],
  ] as const
  return (
    <>
      <table
        className="replacement-impact"
        aria-describedby={settings.length ? 'replacement-settings' : undefined}
      >
        <caption>Effect on current library</caption>
        <thead>
          <tr>
            <th scope="col">Records</th>
            <th scope="col">Added</th>
            <th scope="col">Changed</th>
            <th scope="col">Removed</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, counts]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td>{counts.added}</td>
              <td>{counts.changed}</td>
              <td>{counts.removed}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {settings.length > 0 && (
        <p id="replacement-settings">
          This also changes {list.format(settings.map((key) => settingLabels[key]))}.
        </p>
      )}
    </>
  )
}

export default function Files({
  db,
  scope,
  initial,
  apply,
  draft,
  close,
}: {
  db: Library
  scope: Projection
  initial?: Review
  apply: (review: Review) => Promise<void>
  draft: (title: string, body: string) => void
  close: () => void
}) {
  const [error, setError] = useState('')
  const [review, setReview] = useState<Proposal | undefined>(
    () => initial && localProposal(db, initial),
  )
  const [status, setStatus] = useState('')
  const busy = !!status
  const pending = useRef(false)
  const reader = useRef<AbortController | null>(null)
  const cancelReview = useRef<HTMLButtonElement>(null)
  const alert = useRef<HTMLParagraphElement>(null)

  useLayoutEffect(() => {
    if (status === checking) cancelReview.current?.focus()
    if (error) alert.current?.focus()
  }, [status, error])
  const reviewHeading = useRef<HTMLHeadingElement>(null)

  // The file chooser or Undo button leaves the DOM when the review opens.
  useLayoutEffect(() => {
    if (review) reviewHeading.current?.focus()
  }, [review])

  // Cancelling a preview discards the worker and its uncommitted candidate.
  useLayoutEffect(
    () => () => {
      pending.current = false
      reader.current?.abort()
    },
    [],
  )

  function lostReview() {
    setReview(undefined)
    setError('The review was interrupted. Choose another file. No changes were made.')
  }

  async function run(operation: Operation) {
    if (pending.current) return
    pending.current = true
    setError('')
    try {
      if (operation === 'undo') {
        setStatus('Loading recovery copy…')
        const library = await priorImport()
        if (!pending.current) return
        if (!library) return setError('There is no earlier import to undo.')
        setReview(
          localProposal(db, {
            library,
            undo: true,
            description:
              'Replace the current library, including any new edits, with the copy from before the last import.',
          }),
        )
      } else if ('file' in operation) {
        setStatus(checking)
        const { file } = operation
        if (/\.(md|markdown|txt)$/i.test(file.name)) {
          const text = await file.text()
          if (pending.current) draft(file.name.replace(/\.[^.]+$/, ''), text)
          return
        }
        const controller = new AbortController()
        reader.current = controller
        const proposal = await reviewFile(file, db, controller.signal, lostReview)
        if (pending.current) setReview(proposal)
      } else {
        setStatus('Saving replacement…')
        const { description, undo, materialize } = operation.confirm
        let library: Library
        try {
          library = await materialize()
        } catch {
          if (pending.current) lostReview()
          return
        }
        // A storage error can retry the already transferred candidate.
        if (pending.current) await apply({ library, description, undo })
      }
    } catch (e) {
      if (!pending.current) return
      if (operation === 'undo') {
        setError('The recovery copy is unreadable. Choose another file.')
      } else if ('file' in operation) {
        setError(
          (e instanceof SyntaxError
            ? 'Invalid JSON.'
            : e instanceof Error
              ? e.message
              : 'Unable to read this backup.') + ' Choose another file. No changes were made.',
        )
      } else {
        setError(e instanceof Error ? e.message : 'Save failed. Please retry.')
      }
    } finally {
      if (pending.current) {
        pending.current = false
        setStatus('')
      }
    }
  }

  return (
    <div className="stack">
      {review ? (
        <>
          <h3 ref={reviewHeading} tabIndex={-1} data-initial aria-describedby="replacement-scope">
            Review replacement
          </h3>
          <p id="replacement-scope">{review.description}</p>
          <Impact impact={review.impact} />
          <p className="hint">
            A recovery copy stays on this device. The original file and earlier browser storage stay
            untouched.
          </p>
          <div className="actions">
            <button className="btn" disabled={busy} onClick={close}>
              Cancel
            </button>
            <button
              className="btn primary"
              disabled={busy}
              onClick={() => run({ confirm: review })}
            >
              Confirm replacement
            </button>
          </div>
        </>
      ) : (
        <>
          <h3>Visible workspace</h3>
          <p>
            Export {scope.notes.length} notes and {scope.edges.length} connections. This subset
            excludes hidden entries and Trash.
          </p>
          <div className="actions">
            <button className="btn" onClick={() => download('visible', scopedExport(scope))}>
              <Download />
              Visible JSON
            </button>
            <button className="btn" onClick={() => download('notes', markdown(scope), 'md')}>
              <FileText />
              Markdown
            </button>
          </div>
          <hr />
          <h3>Full library</h3>
          <p>
            Includes all workspaces, hidden examples, excluded subjects, Trash, cross-links and
            settings. Store this readable file somewhere safe.
          </p>
          <button className="btn" onClick={() => download('backup', db)}>
            <Download />
            Full JSON backup
          </button>
          <hr />
          <h3>Import</h3>
          <p>Review a JSON replacement or open a text or Markdown file as an editable draft.</p>
          <label>
            Choose a file
            <input
              type="file"
              disabled={busy}
              accept=".json,.md,.txt,.markdown"
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) void run({ file })
              }}
            />
          </label>
          <button className="text-btn" disabled={busy} onClick={() => run('undo')}>
            <Undo2 />
            Undo last import
          </button>
        </>
      )}
      {busy && (
        <p className="import-status" role="status">
          {status}
        </p>
      )}
      {status === checking && (
        <button ref={cancelReview} className="btn" onClick={close}>
          Cancel review
        </button>
      )}
      {error && (
        <p ref={alert} tabIndex={-1} role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
