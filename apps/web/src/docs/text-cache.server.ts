import '@tanstack/react-start/server-only'

// The docs only change with a build, so a production server renders each
// text once and lets CDNs keep it. Dev stays fresh so edits show up at once.
const IS_MEMOIZED = !import.meta.env.DEV

export const DOCS_TEXT_CACHE_HEADERS: Record<string, string> = IS_MEMOIZED
  ? { 'cache-control': 'public, max-age=300, s-maxage=3600' }
  : {}

export const memoizeDocsText = <T>(
  build: () => Promise<T>,
): (() => Promise<T>) => {
  let pending: Promise<T> | undefined

  return async () => {
    if (!IS_MEMOIZED) return await build()

    pending ??= build().catch((error: unknown) => {
      pending = undefined
      throw error
    })

    return await pending
  }
}
