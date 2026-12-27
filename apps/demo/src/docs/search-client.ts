import type { DocsSearchResult } from './search-pages'

import { DOCS_SEARCH_PATH } from './shared'

let worker: undefined | Worker
let idleTimer: number | undefined

const release = (current: Worker) => {
  if (current !== worker) return
  window.clearTimeout(idleTimer)
  current.terminate()
  worker = undefined
}

const queryWorker = async (
  current: Worker,
  term: string,
  signal: AbortSignal,
): Promise<DocsSearchResult[]> =>
  await new Promise((resolve, reject) => {
    const { port1, port2 } = new MessageChannel()
    const cleanup = () => {
      window.clearTimeout(timeout)
      port1.close()
      current.removeEventListener('error', fail)
      signal.removeEventListener('abort', abort)
    }
    const fail = () => {
      cleanup()
      reject(new Error('Docs search worker unavailable'))
    }
    const abort = () => {
      cleanup()
      reject(new DOMException('Search aborted', 'AbortError'))
    }
    const timeout = window.setTimeout(fail, 10_000)
    signal.addEventListener('abort', abort, { once: true })
    current.addEventListener('error', fail, { once: true })
    port1.onmessage = ({ data }: MessageEvent<DocsSearchResult[] | null>) => {
      if (!data) return fail()
      cleanup()
      resolve(data)
    }
    current.postMessage(term, [port2])
  })

export const searchDocs = async (
  term: string,
  signal: AbortSignal,
): Promise<DocsSearchResult[]> => {
  signal.throwIfAborted()
  if (typeof Worker !== 'undefined') {
    let current: undefined | Worker
    try {
      worker ??= new Worker(new URL('./search.worker.ts', import.meta.url), {
        type: 'module',
      })
      current = worker
      window.clearTimeout(idleTimer)
      idleTimer = window.setTimeout(() => {
        if (current) release(current)
      }, 120_000)

      return await queryWorker(current, term, signal)
    } catch {
      // Aborting a stale query should keep the download for the next one.
      signal.throwIfAborted()
      if (current) release(current)
    }
  }

  // Also works in browsers that block module workers via CSP.
  const response = await fetch(
    `${DOCS_SEARCH_PATH}?${new URLSearchParams({ query: term }).toString()}`,
    { signal },
  )
  if (!response.ok)
    throw new Error(`The docs search answered ${response.status}.`)

  return await response.json()
}
