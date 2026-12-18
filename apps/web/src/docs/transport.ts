import { notFound } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { getBreadcrumbItems } from 'fumadocs-core/breadcrumb'
import { z } from 'zod'

import { DOCS_PAGE_TREE_PATH } from './asset-path'
import { docsSection, readDocsPageTree } from './icons.server'
import { docsSectionOf } from './section'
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
    const ancestors = getBreadcrumbItems(page.url, tree, {}).flatMap(
      ({ name, url }) =>
        typeof name === 'string' ? [{ name, url: url ?? null }] : [],
    )
    const root = docsSection(tree, page.url)
    const section = root && docsSectionOf(root.url)
    const sectionTitle = root?.title
    const titleTrail =
      ancestors.length > 0 || !sectionTitle
        ? ancestors.map(({ name }) => name).reverse()
        : [sectionTitle]

    return {
      breadcrumbs: [
        ...(root && root.url !== page.url
          ? [{ name: root.title, url: root.url }]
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
