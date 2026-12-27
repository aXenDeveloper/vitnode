import { defineDocs } from 'fumadocs-mdx/macro'

import { docsPageSchema } from './implementation/schema'

export const docs = defineDocs({
  dir: '../../docs',
  docs: {
    async: true,
    // Keep internal Markdown design notes out of the public collection.
    files: ['**/*.mdx'],
    postprocess: {
      includeProcessedMarkdown: true,
    },
    schema: docsPageSchema,
  },
})
