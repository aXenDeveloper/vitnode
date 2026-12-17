import '@tanstack/react-start/server-only'
import { componentNameToIconName } from '@vitnode/core/lib/emoji-icon'

import type { DocsSearchPage } from './search-pages'

import { readDocsAsset } from './assets.server'
import { DOCS_SEARCH_DATA_PATH } from './shared'

/** Reads the text of every page, which loads every compiled docs page. */
export const collectDocsSearchPages = async (): Promise<DocsSearchPage[]> => {
  const [{ toDocuments }, { source }] = await Promise.all([
    import('fumadocs-core/search/orama-cloud'),
    import('./source.server'),
  ])
  const documents = await toDocuments(source)

  return documents.map(
    ({ breadcrumbs, description, structured, title, url }) => {
      const icon = source.getPageByHref(url)?.page.data.icon
      return {
        icon: icon ? componentNameToIconName(icon) : undefined,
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
      }
    },
  )
}

let pages: DocsSearchPage[] | undefined

/** The fallback endpoint may reuse the data, never another invocation's I/O. */
export const getDocsSearchPages = async (
  origin: string,
): Promise<DocsSearchPage[] | Response> => {
  if (pages) return pages
  const response = await readDocsAsset(origin, DOCS_SEARCH_DATA_PATH)
  if (response && !response.ok) return response
  const result: DocsSearchPage[] = response
    ? await response.json()
    : await collectDocsSearchPages()
  if (!import.meta.env.DEV) pages = result

  return result
}
