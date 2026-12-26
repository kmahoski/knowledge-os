import { replacementImpact } from './replacement'
import type { Library } from './types'

export type Review = { library: Library; description: string; undo?: boolean }

export function summarize(before: Library, after: Library) {
  return replacementImpact(before, after)
}

export type Summary = ReturnType<typeof summarize>
export type Proposal = {
  description: string
  impact: Summary
  undo?: boolean
  materialize: () => Promise<Library>
}

export function localProposal(current: Library, review: Review): Proposal {
  const { library, description, undo } = review
  return {
    description,
    undo,
    impact: summarize(current, library),
    materialize: async () => library,
  }
}

export type Request = { kind: 'review'; file: File; current: Library } | { kind: 'confirm' }
export type Reply =
  | { kind: 'ready'; description: string; impact: Summary }
  | { kind: 'library'; library: Library }
  | { kind: 'error'; message: string }
