import '@tanstack/react-start/server-only'
import { toDocuments } from 'fumadocs-core/search/orama-cloud'

import type { DocsSearchPage } from './search-pages'

import { DOCS_SEARCH_DATA_PATH } from './shared'
import { source } from './source.server'

interface AssetsBinding {
  fetch: (request: Request) => Promise<Response>
}

/** Reads the text of every page, which loads every compiled docs page. */
export const collectDocsSearchPages = async (): Promise<DocsSearchPage[]> => {
  const documents = await toDocuments(source)

  return documents.map(
    ({ breadcrumbs, description, structured, title, url }) => ({
      breadcrumbs: breadcrumbs ?? [],
      description: description ?? '',
      sections: [
        ...structured.headings.map(({ content, id }) => ({
          heading: id,
          isHeading: true,
          text: content,
        })),
        ...structured.contents
          // A component on its own, such as `<Preview name="spinner" />`.
          .filter(({ content }) => !/^<[^>]*\/>$/.test(content))
          .map(({ content, heading, table }) => ({
            heading,
            table,
            text: content,
          })),
      ],
      title,
      url,
    }),
  )
}

/**
 * On Cloudflare Workers, the file the build prerendered: loading every
 * compiled docs page there takes the Worker past its 128 MB memory limit, and
 * Cloudflare then answers visitors with Error 1102.
 */
const readDocsSearchPages = async (
  origin: string,
): Promise<DocsSearchPage[]> => {
  const assets = (globalThis as { __env__?: { ASSETS?: AssetsBinding } })
    .__env__?.ASSETS
  if (!assets) return await collectDocsSearchPages()

  const response = await assets.fetch(
    new Request(new URL(DOCS_SEARCH_DATA_PATH, origin)),
  )
  if (!response.ok) {
    await response.body?.cancel()
    throw new Error(`The docs search data answered ${response.status}.`)
  }

  return await response.json()
}

let searchPages: Promise<DocsSearchPage[]> | undefined

/** The pages the docs search reads, loaded once per server. */
export const getDocsSearchPages = async (
  origin: string,
): Promise<DocsSearchPage[]> => {
  searchPages ??= readDocsSearchPages(origin).catch((error: unknown) => {
    searchPages = undefined
    throw error
  })

  return await searchPages
}
