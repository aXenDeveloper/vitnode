import '@tanstack/react-start/server-only'
import { isWorkerdRuntime } from '@vitnode/api/ws/runtime'

interface AssetsBinding {
  fetch: (request: Request) => Promise<Response>
}

/**
 * The build and local server can read the MDX source. In workerd even a
 * missing binding or stale deployment must never load the whole collection.
 */
export const readDocsAsset = async (
  origin: string,
  path: string,
): Promise<Response | undefined> => {
  const assets = (globalThis as { __env__?: { ASSETS?: AssetsBinding } })
    .__env__?.ASSETS
  if (!assets && !isWorkerdRuntime()) return undefined

  if (assets) {
    const response = await assets.fetch(new Request(new URL(path, origin)))
    if (response.ok) return response
    await response.body?.cancel()
  }

  return new Response('Documentation asset unavailable', {
    headers: { 'cache-control': 'no-store' },
    status: 503,
  })
}
