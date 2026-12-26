// The durable format uses calendar dates for events and ISO timestamps for edits.
export type Workspace = string
export type View = Workspace | 'connected'
export interface Collection {
  id: string
  home: Workspace
  name: string
  icon: string
  color: string
}
export interface Note {
  id: string
  home: Workspace
  c: string
  title: string
  body: string
  tags: string[]
  star: boolean
  date?: string
  created: string
  updated: string
  x?: number
  y?: number
  size?: number
  rank?: number
  example?: boolean
  trashed?: boolean
}
export interface Edge {
  id: string
  from: string
  to: string
}
export interface Projection {
  collections: Collection[]
  notes: Note[]
  edges: Edge[]
}
export interface Library extends Projection {
  version: 3
  generation: number
  view: View
  included: string[]
  examples: boolean
  recent: Record<string, string[]>
  options: Record<string, Record<string, boolean | string | number>>
  dismissed: string[]
}
