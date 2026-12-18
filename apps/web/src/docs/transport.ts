import { notFound } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { getBreadcrumbItems } from 'fumadocs-core/breadcrumb'
import { z } from 'zod'

import { DOCS_PAGE_TREE_PATH } from './asset-path'
import { docsSectionTitle, readDocsPageTree } from './icons.server'
import { docsGithubUrl, encodeMarkdownUrl } from './shared'

const docsSlugSchema = z
  .string()
  .max(512)
  .transform((splat) => splat.split('/').filter(Boolean))

export const getDocsPage = createServerFn({ method: 'GET' })
  .validator(docsSlugSchema)
  .handler(async ({ data: slugs }) => {
    const { source } = await import('./source.server')
    const page = source.getPage(slugs)

    // oxlint-disable-next-line typescript/only-throw-error
    if (!page) throw notFound()

    const tree = source.getPageTree()
    const ancestors = getBreadcrumbItems(page.url, tree, {})
      .slice(0, -1)
      .flatMap(({ name, url }) =>
        typeof name === 'string' ? [{ name, url: url ?? null }] : [],
      )
    const section = page.slugs[0]
    const sectionTitle = docsSectionTitle(tree, page.url)
    const titleTrail =
      ancestors.length > 0 || !sectionTitle
        ? ancestors.map(({ name }) => name).reverse()
        : [sectionTitle]
    const sectionUrl = section ? `/docs/${section}` : null

    return {
      breadcrumbs: [
        ...(sectionTitle && sectionUrl && sectionUrl !== page.url
          ? [{ name: sectionTitle, url: sectionUrl }]
          : []),
        ...ancestors,
        { name: page.data.title, url: page.url },
      ],
      description: page.data.description,
      githubUrl: docsGithubUrl(page.path),
      implementation: page.data.implementation,
      markdownUrl: encodeMarkdownUrl(page.slugs),
      metaTitle: [page.data.title, ...titleTrail].join(' - '),
      path: page.path,
      section:
        section && sectionTitle ? { id: section, title: sectionTitle } : null,
      title: page.data.title,
      url: page.url,
    }
  })

export type DocsPageData = Awaited<ReturnType<typeof getDocsPage>>

const getServerPageTree = createServerFn({ method: 'GET' }).handler(
  async () => await readDocsPageTree(),
)

// Client navigations can use the static asset without invoking a Worker.
export const getDocsPageTree = async (): Promise<
  Awaited<ReturnType<typeof getServerPageTree>>
> => {
  if (import.meta.env.SSR || import.meta.env.DEV)
    return await getServerPageTree()

  const response = await fetch(DOCS_PAGE_TREE_PATH)
  if (!response.ok) throw new Error('Docs navigation unavailable')

  return await response.json()
}
