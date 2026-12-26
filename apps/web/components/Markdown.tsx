import ReactMarkdown from 'react-markdown'
import { linkedTitles, neighbors, renderWiki } from '../lib/links'
import type { Note, Projection } from '../lib/types'
import { visible } from '../lib/scope'
import styles from './Editor.module.css'

interface Props {
  body: string
  scope: Projection
  note: Note
  onSelect: (id: string) => void
  preview?: Set<string>
}

export default function Markdown({ body, scope: input, note, onSelect, preview }: Props) {
  const scope = visible(input)
  const ids = preview ?? neighbors(scope, note.id)
  const targets = scope.notes.filter((n) => ids.has(n.id))
  const titles = linkedTitles(targets)
  return (
    <div className={styles.markdown}>
      <ReactMarkdown
        skipHtml
        remarkPlugins={[renderWiki(titles)]}
        components={{
          a({ href, children }) {
            if (href?.startsWith('#note-')) {
              const id = href.slice(6)
              if (targets.some((n) => n.id === id)) {
                return (
                  <button
                    className={styles.wiki}
                    type="button"
                    disabled={!!preview}
                    onClick={() => onSelect(id)}
                  >
                    {children}
                  </button>
                )
              }
            }
            if (!href || !/^https?:\/\//i.test(href)) return <>{children}</>
            return (
              <a href={href} target="_blank" rel="noopener noreferrer">
                {children}
              </a>
            )
          },
          // Remote images would disclose an automatic request whenever a note opens.
          img: ({ alt }) => <span>{alt || 'Image'}</span>,
        }}
      >
        {body}
      </ReactMarkdown>
    </div>
  )
}
