import { preview } from './interchange'
import { localProposal, type Proposal, type Reply, type Request } from './review-data'
import type { Library } from './types'

// This threshold selects the execution context only. There is no import cap.
const backgroundBytes = 512 * 1024

export async function reviewFile(
  file: File,
  current: Library,
  signal: AbortSignal,
  onLost: () => void,
): Promise<Proposal> {
  signal.throwIfAborted()
  if (
    typeof Worker === 'undefined' ||
    (file.size < backgroundBytes && current.notes.length < 2000)
  ) {
    const raw = await file.text()
    signal.throwIfAborted()
    return localProposal(current, preview(JSON.parse(raw), current))
  }

  const failure = () => new Error('Could not complete the local review.')
  let worker: Worker
  try {
    worker = new Worker(
      new URL(/* webpackChunkName: "backup-review" */ './file-review.worker.ts', import.meta.url),
      { name: 'backup-review' },
    )
  } catch {
    // A browser exception can include a URL or other sensitive details.
    throw failure()
  }

  let stopped = false
  let rejectPending: ((error: Error) => void) | undefined
  function stop() {
    if (stopped) return
    stopped = true
    worker.onmessage = null
    worker.removeEventListener('error', lost)
    worker.removeEventListener('messageerror', lost)
    worker.terminate()
    signal.removeEventListener('abort', abort)
  }

  function abort() {
    stop()
    rejectPending?.(signal.reason)
  }

  // During a request, reject the pending operation. Between requests,
  // invalidate the displayed review so it cannot confirm a lost candidate.
  function lost(event: Event) {
    event.preventDefault()
    if (stopped) return
    stop()
    if (rejectPending) rejectPending(failure())
    else onLost()
  }

  signal.addEventListener('abort', abort, { once: true })
  worker.addEventListener('error', lost)
  // Some browsers dispatch the event without exposing an onmessageerror property.
  worker.addEventListener('messageerror', lost)

  function exchange(request: Request) {
    return new Promise<Reply>((resolve, reject) => {
      signal.throwIfAborted()
      if (stopped) throw failure()
      rejectPending = reject
      worker.onmessage = ({ data }: MessageEvent<Reply>) => {
        worker.onmessage = null
        rejectPending = undefined
        if (data.kind === 'error') reject(new Error(data.message))
        else resolve(data)
      }
      try {
        worker.postMessage(request)
      } catch {
        stop()
        reject(failure())
      }
    })
  }

  async function receiveLibrary() {
    try {
      const result = await exchange({ kind: 'confirm' })
      if (result.kind !== 'library') throw new Error('Choose the backup again.')
      return result.library
    } finally {
      stop()
    }
  }

  try {
    const result = await exchange({ kind: 'review', file, current })
    if (result.kind !== 'ready') throw new Error('Unable to check this backup.')
    // If the write fails, a deliberate retry must use the exact same data.
    let confirmed: Promise<Library> | undefined
    return {
      description: result.description,
      impact: result.impact,
      materialize: () => (confirmed ??= receiveLibrary()),
    }
  } catch (error) {
    stop()
    throw error
  }
}
