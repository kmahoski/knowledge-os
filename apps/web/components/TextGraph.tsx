'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Link2, Sparkles } from 'lucide-react'
import {
  acceptSelection,
  analyzeText,
  conceptMatches,
  domainSample,
  personalSample,
  type Analysis,
  type Choice,
} from '../lib/analysis'
import { describe, destination } from '../lib/links'
import type { Edge, Note, Projection } from '../lib/types'
import { visible } from '../lib/scope'
import styles from './Editor.module.css'

interface Props {
  scope: Projection
  onCancel: () => void
  onSave: (notes: Note[], edges: Edge[]) => Promise<void>
  onDirty?: (dirty: boolean) => void
}

interface Review extends Choice {
  graph: Analysis
  tab: 'concepts' | 'links'
  active: number
}

function selectedLink(review: Review, i: number) {
  const edge = review.graph.edges[i]
  return review.links.has(i) && review.concepts.has(edge.a) && review.concepts.has(edge.b)
}

function Preview({ review, inspect }: { review: Review; inspect: (i: number) => void }) {
  const { nodes, edges } = review.graph
  const positions = nodes.map((_, i) => {
    if (i === 0) return { x: 50, y: 50 }
    const angle = ((i - 1) * 2 * Math.PI) / (nodes.length - 1) - Math.PI / 2
    return { x: 50 + 38 * Math.cos(angle), y: 50 + 38 * Math.sin(angle) }
  })
  const focus =
    review.tab === 'links' ? [edges[review.active].a, edges[review.active].b] : [review.active]
  return (
    <div className={styles.graph} role="group" aria-label="Proposed concepts and links">
      <svg aria-hidden="true" viewBox="0 0 100 100">
        {edges.map(
          (edge, i) =>
            selectedLink(review, i) && (
              <line
                key={i}
                x1={positions[edge.a].x}
                y1={positions[edge.a].y}
                x2={positions[edge.b].x}
                y2={positions[edge.b].y}
                stroke={review.tab === 'links' && i === review.active ? '#5643bf' : '#c8c3eb'}
                strokeWidth={Math.min(0.45 * edge.weight, 1.2)}
              />
            ),
        )}
      </svg>
      {nodes.map((node, i) => (
        <button
          type="button"
          key={i}
          className={styles.dot}
          aria-label={'Show evidence for ' + node.label}
          title={node.label}
          onClick={() => inspect(i)}
          aria-pressed={focus.includes(i)}
          data-skipped={!review.concepts.has(i)}
          style={{ left: positions[i].x + '%', top: positions[i].y + '%' }}
        >
          {i + 1}
        </button>
      ))}
    </div>
  )
}

export default function TextGraph({ scope: input, onCancel, onSave, onDirty }: Props) {
  const scope = visible(input)
  const [collectionId, setCollectionId] = useState(scope.collections[0]?.id)
  const collection = scope.collections.find((c) => c.id === collectionId)
  const [text, setText] = useState('')
  const [review, setReview] = useState<Review | null>(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const source = useRef<HTMLTextAreaElement>(null)
  const alert = useRef<HTMLParagraphElement>(null)
  const graph = review?.graph

  useEffect(() => {
    if (error) alert.current?.focus()
  }, [error])
  useEffect(() => {
    if (graph) heading.current?.focus()
    else source.current?.focus()
  }, [graph])
  useEffect(() => {
    onDirty?.(!!text)
  }, [onDirty, text])

  function generate() {
    const parsed = analyzeText(text)
    if (!parsed.nodes.length)
      return setError('Add a few sentences with distinctive words, then try again.')
    setReview({
      graph: parsed,
      tab: 'concepts',
      active: 0,
      concepts: new Set(parsed.nodes.keys()),
      links: new Set(parsed.edges.keys()),
      matches: new Map(),
    })
    setError('')
  }

  const failure = error && (
    <p ref={alert} role="alert" tabIndex={-1} className={styles.error}>
      {error}
    </p>
  )
  if (!collection) return <p>Choose a workspace with a collection for new notes.</p>
  if (!review)
    return (
      <div className={styles.form}>
        <p className={styles.hint}>
          Find key phrases in English text and review suggested links from shared sentences.
          Analysis runs in this browser.
        </p>
        <div>
          <div className={styles.row}>
            <label htmlFor="graph-source">Source text</label>
            <button
              type="button"
              className={styles.text}
              disabled={!!text}
              onClick={() => {
                setText(collection.home === 'personal' ? personalSample : domainSample)
                setError('')
                source.current?.focus()
              }}
            >
              <Sparkles size={15} /> Try example
            </button>
          </div>
          <textarea
            data-initial
            id="graph-source"
            rows={7}
            value={text}
            ref={source}
            placeholder="Paste a note, an excerpt or a few paragraphs…"
            onChange={(e) => setText(e.target.value)}
          />
        </div>
        <label>
          Collection for new notes
          <select
            aria-label="Collection for new notes"
            value={collectionId}
            onChange={(e) => setCollectionId(e.target.value)}
          >
            {scope.collections.map((c) => (
              <option value={c.id} key={c.id}>
                {destination(c)}
              </option>
            ))}
          </select>
        </label>
        {failure}
        <div className={styles.actions}>
          <button type="button" className={styles.secondary} onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className={styles.primary}
            onClick={generate}
            disabled={!text.trim()}
          >
            Generate graph
          </button>
        </div>
      </div>
    )

  const { nodes, edges } = review.graph
  const matches = conceptMatches(scope, collection.home, review.graph)
  const conceptTab = review.tab === 'concepts'
  const focused = conceptTab ? nodes[review.active] : edges[review.active]
  const pair = (edge: Analysis['edges'][number]) =>
    nodes[edge.a].label + ' + ' + nodes[edge.b].label
  const linkCount = edges.filter((_, i) => selectedLink(review, i)).length
  const actions = conceptTab ? nodes.map((n) => n.label) : edges.map(pair)
  const toggle = (index: number) => {
    const selected = new Set(review[review.tab])
    if (selected.has(index)) selected.delete(index)
    else selected.add(index)
    setReview({ ...review, [review.tab]: selected })
  }
  const inspect = (active: number) => setReview({ ...review, tab: 'concepts', active })
  const accept = async () => {
    if (saving) return
    setError('')
    setSaving(true)
    try {
      const additions = acceptSelection(scope, collection, review.graph, review)
      if (!additions.notes.length && !additions.edges.length) {
        setError('The selected notes and links already exist. Choose another suggestion or cancel.')
        return
      }
      await onSave(additions.notes, additions.edges)
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : 'Save failed. Your selection is still here. Try again.',
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className={styles.form}>
      <div>
        <h3 tabIndex={-1} ref={heading}>
          Review graph
        </h3>
        <p className={styles.hint}>
          New notes go to {destination(collection)}. Matching titles reuse existing notes. Uncheck
          any concepts or links you want to skip.
        </p>
      </div>
      <div className={styles.review}>
        <Preview review={review} inspect={inspect} />
        <div>
          <div className={styles.tabs} role="group" aria-label="Review suggestions">
            <button type="button" aria-pressed={conceptTab} onClick={() => inspect(0)}>
              Concepts · {nodes.length}
            </button>
            <button
              type="button"
              aria-pressed={!conceptTab}
              disabled={!edges.length}
              onClick={() => setReview({ ...review, tab: 'links', active: 0 })}
            >
              Links · {edges.length}
            </button>
          </div>
          <div className={styles.reviewList}>
            {!conceptTab && (
              <button
                type="button"
                className={styles.text}
                onClick={() =>
                  setReview({
                    ...review,
                    links: review.links.size ? new Set() : new Set(edges.keys()),
                  })
                }
              >
                {review.links.size ? 'Skip all links' : 'Select all links'}
              </button>
            )}
            {actions.map((label, i) => {
              const blocked =
                !conceptTab &&
                (!review.concepts.has(edges[i].a) || !review.concepts.has(edges[i].b))
              return (
                <div className={styles.reviewItem} data-active={i === review.active} key={i}>
                  <input
                    type="checkbox"
                    checked={!blocked && review[review.tab].has(i)}
                    disabled={blocked}
                    onChange={() => toggle(i)}
                    aria-label={'Include ' + label}
                  />
                  <button
                    type="button"
                    aria-pressed={i === review.active}
                    onClick={() => setReview({ ...review, active: i })}
                  >
                    {conceptTab && <span>{i + 1}</span>}
                    {label}
                    {conceptTab && matches[i].length > 0 && (
                      <Link2 size={14} aria-label="Existing note" />
                    )}
                  </button>
                </div>
              )
            })}
          </div>
        </div>
      </div>
      {matches.map(
        (options, i) =>
          options.length > 1 &&
          review.concepts.has(i) && (
            <label key={i}>
              Choose an existing note for {nodes[i].label}
              <select
                value={review.matches.get(i) ?? ''}
                onChange={(e) =>
                  setReview({ ...review, matches: new Map(review.matches).set(i, e.target.value) })
                }
              >
                <option disabled value="">
                  Choose a match
                </option>
                {options.map((n) => (
                  <option key={n.id} value={n.id}>
                    {describe(n, scope)} · {n.id.slice(0, 8)}
                  </option>
                ))}
              </select>
            </label>
          ),
      )}
      <section aria-live="polite" className={styles.evidence}>
        <h4>{actions[review.active]}</h4>
        <p className={styles.hint}>
          {'count' in focused
            ? focused.count + (focused.count === 1 ? ' mention' : ' mentions')
            : focused.weight + (focused.weight === 1 ? ' shared sentence' : ' shared sentences')}
        </p>
        {focused.sentences.map((sentence) => (
          <p key={sentence}>{sentence}</p>
        ))}
      </section>
      {failure}
      <div className={styles.actions}>
        <span className={styles.hint} role="status">
          {review.concepts.size} selected · {linkCount} links
        </span>
        <button
          type="button"
          className={styles.text}
          disabled={saving}
          onClick={() => {
            setReview(null)
            setError('')
          }}
        >
          <ArrowLeft size={14} /> Back
        </button>
        <button type="button" className={styles.secondary} disabled={saving} onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className={styles.primary}
          disabled={saving || !review.concepts.size}
          onClick={accept}
        >
          {saving ? 'Saving…' : 'Add to graph'}
        </button>
      </div>
    </div>
  )
}
