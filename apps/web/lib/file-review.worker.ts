import { preview } from './interchange'
import { summarize, type Request, type Reply } from './review-data'
import type { Library } from './types'

// One dedicated, local worker per file. It has no storage or network work.
// Only return the proposed library if the user accepts the summary.
let candidate: Library | undefined
const send = (reply: Reply) => self.postMessage(reply)
self.onmessage = async ({ data }: MessageEvent<Request>) => {
  if (data.kind === 'confirm') {
    if (candidate) send({ kind: 'library', library: candidate })
    else send({ kind: 'error', message: 'This review is no longer available.' })
    return
  }
  try {
    const text = await data.file.text()
    const { library, description } = preview(JSON.parse(text), data.current)
    const impact = summarize(data.current, library)
    candidate = library
    send({ kind: 'ready', description, impact })
  } catch (error) {
    // A JSON parser diagnostic may quote the actual note. Only display
    // known validation messages or generic read/parse failures.
    const message =
      error instanceof SyntaxError
        ? 'Invalid JSON.'
        : error instanceof Error &&
            error.message.endsWith('Check the source or choose another backup.')
          ? error.message
          : 'Unable to check this backup.'
    send({ kind: 'error', message })
  }
}
