import { Camera, ChevronRight, Feather, BookOpen, Plus, Waypoints, ArrowRight } from 'lucide-react'
import type { Projection } from '../lib/types'
import { GroupIcon } from './ui'

const prompts = [
  ['about', 'Self-reflection', 'When do I feel most like myself?'],
  ['people', 'Person', 'What do I want to remember about someone?'],
  ['memories', 'Memory', 'Which moment would I like to revisit in ten years?'],
  ['tastes', 'Preference', 'What have I changed my mind about lately?'],
  ['ideas', 'Idea', 'What would I try if I had a free afternoon?'],
  ['life', 'Everyday life', 'Which small ritual makes my day better?'],
]
type Capture = (id?: string, prompt?: string, title?: string) => void
export function Reflect({ scope, create }: { scope: Projection; create: Capture }) {
  return (
    <div className="stack">
      {prompts.map(([id, title, question]) => (
        <button key={id} className="choice" aria-label={title} onClick={() => create(id, question)}>
          <GroupIcon group={scope.collections.find((c) => c.id === id)} size={22} />
          <span>
            <b>{title}</b>
            <small>{question}</small>
          </span>
          <ChevronRight />
        </button>
      ))}
      <div className="actions">
        <button className="btn" onClick={() => create('life', 'What happened today?')}>
          <BookOpen />
          Journal
        </button>
        <button
          className="text-btn"
          onClick={() => create('about', 'Introduce yourself in your own words.', 'About Me')}
        >
          About Me
        </button>
      </div>
    </div>
  )
}

const positions = [
  [62, 58],
  [32, 120],
  [147, 32],
  [245, 54],
  [270, 120],
  [165, 150],
]
export function Empty({
  scope,
  view,
  create,
  examples,
  reflect,
}: {
  scope: Projection
  view: string
  create: Capture
  examples: () => void
  reflect: () => void
}) {
  const personal = view === 'personal' || view === 'connected'
  const groups = scope.collections.slice(0, 6)
  return (
    <div className="empty">
      <div className="intro">
        <div className="starter-graph">
          <svg viewBox="0 0 300 180" aria-hidden="true">
            {groups.map((c, i) => (
              <path
                key={c.id}
                stroke={c.color}
                opacity=".38"
                fill="none"
                strokeWidth="1.2"
                d={
                  'M150 92 L' +
                  positions[i].join(' ') +
                  ' L' +
                  positions[(i + 1) % groups.length].join(' ')
                }
              />
            ))}
          </svg>
          {groups.map((c, i) => (
            <button
              key={c.id}
              title={c.name}
              aria-label={'Write in ' + c.name}
              onClick={() => create(c.id, prompts.find((p) => p[0] === c.id)?.[2])}
              style={{
                left: positions[i][0] / 3 + '%',
                top: positions[i][1] / 1.8 + '%',
                color: c.color,
              }}
            >
              <GroupIcon group={c} size={19} />
            </button>
          ))}
          <button
            className="center-node"
            aria-label={personal ? 'Choose a reflection' : 'Create a note'}
            onClick={() => (personal ? reflect() : create())}
          >
            {personal ? <Feather /> : <Waypoints />}
          </button>
        </div>
        <h2>{personal ? 'What would you like to remember?' : 'What are you exploring?'}</h2>
        <p>
          {personal
            ? 'Write about a person, a moment or an idea. Link two notes to see how they connect.'
            : 'Choose a subject and add your first note.'}
        </p>
        <div className="actions">
          <button className="btn primary" onClick={() => create()}>
            <Plus />
            Write a note
          </button>
          {personal && (
            <button className="btn" onClick={() => create('memories', prompts[2][2])}>
              <Camera />
              Capture a memory
            </button>
          )}
        </div>
        {(personal || view === 'domain') && (
          <button className="text-btn" onClick={examples}>
            Load fictional examples <ArrowRight />
          </button>
        )}
      </div>
      <small className="empty-total">0 notes · 0 connections</small>
    </div>
  )
}
