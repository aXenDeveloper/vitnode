// Development aid: logs every request the server entry has not finished after
// `SLOW_AFTER_MS`, so a request that never ends shows up by name before
// enough of them pile up to stall the dev proxy. A request counts as finished
// when its response body has been fully sent, not when the handler returns,
// so a streamed SSR render that never closes is caught too.

const SLOW_AFTER_MS = 30_000
const CHECK_EVERY_MS = 10_000

interface OpenRequest {
  clientGone: boolean
  label: string
  phase: 'body' | 'handler'
  reported: boolean
  startedAt: number
}

const STATE_KEY = Symbol.for('vitnode.dev.slow-request-log')

interface SlowRequestState {
  nextId: number
  open: Map<number, OpenRequest>
  timer?: ReturnType<typeof setInterval>
}

const holder = globalThis as typeof globalThis & {
  [STATE_KEY]?: SlowRequestState
}

// On `globalThis` so a hot reload of the server entry keeps one table and one
// timer instead of starting another of each.
const state: SlowRequestState = (holder[STATE_KEY] ??= {
  nextId: 0,
  open: new Map<number, OpenRequest>(),
})

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`

const describe = (entry: OpenRequest, now: number) =>
  `${entry.label}: ${seconds(now - entry.startedAt)}, stuck in ${
    entry.phase === 'handler' ? 'the handler' : 'the response body'
  }${entry.clientGone ? ', client already disconnected' : ''}`

const check = () => {
  const now = Date.now()
  const slow = Array.from(state.open.values()).filter(
    (entry) => now - entry.startedAt >= SLOW_AFTER_MS,
  )
  const fresh = slow.filter((entry) => !entry.reported)
  if (fresh.length === 0) return

  for (const entry of fresh) entry.reported = true
  // oxlint-disable-next-line no-console
  console.warn(
    `[slow-request] ${String(slow.length)} of ${String(state.open.size)} open requests are over ${seconds(SLOW_AFTER_MS)}:\n${fresh
      .map((entry) => `  ${describe(entry, now)}`)
      .join('\n')}`,
  )
}

const finish = (id: number) => {
  const entry = state.open.get(id)
  if (!entry) return
  state.open.delete(id)
  if (entry.reported) {
    // oxlint-disable-next-line no-console
    console.warn(
      `[slow-request] finished after ${seconds(Date.now() - entry.startedAt)}: ${entry.label}`,
    )
  }
}

type Fetch = (
  request: Request,
  ...rest: never[]
) => Response | Promise<Response>

/** Wraps a server entry's `fetch` so slow requests are logged. Dev only. */
export const withSlowRequestLog = (fetch: Fetch): Fetch => {
  if (!state.timer) {
    state.timer = setInterval(check, CHECK_EVERY_MS)
    state.timer.unref?.()
  }

  return async (request, ...rest) => {
    const id = state.nextId++
    const url = new URL(request.url)
    const entry: OpenRequest = {
      clientGone: false,
      label: `${request.method} ${url.pathname}${url.search}`,
      phase: 'handler',
      reported: false,
      startedAt: Date.now(),
    }
    state.open.set(id, entry)
    request.signal.addEventListener(
      'abort',
      () => {
        entry.clientGone = true
      },
      { once: true },
    )

    let response: Response
    try {
      response = await fetch(request, ...rest)
    } catch (error) {
      finish(id)
      throw error
    }

    // Upgrades (101) must pass through untouched.
    if (!response.body || response.status < 200) {
      finish(id)
      return response
    }

    entry.phase = 'body'
    const reader = response.body.getReader()
    const tracked = new ReadableStream<Uint8Array>({
      async cancel(reason) {
        finish(id)
        await reader.cancel(reason)
      },
      async pull(controller) {
        try {
          const { done, value } = await reader.read()
          if (done) {
            finish(id)
            controller.close()
          } else controller.enqueue(value)
        } catch (error) {
          finish(id)
          controller.error(error)
        }
      },
    })

    return new Response(tracked, {
      headers: response.headers,
      status: response.status,
      statusText: response.statusText,
    })
  }
}
