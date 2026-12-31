import React from 'react'
import { InspectionView } from '../../../../packages/vitnode/src/tanstack/admin/debug/inspection-view'

const rows = ['blog.post', 'forum.topic'].map((contentTypeId, index) => ({
  contentTypeId,
  pluginId: index ? '@vitnode/forum' : '@vitnode/blog',
  features: {
    publicApi: true,
    editorial: true,
    search: true,
    scheduling: !index,
  },
  search: {
    expectedTotal: index ? 75 : 128,
    canonicalIndexedTotal: index ? 72 : 128,
    healthy: !index,
    provider: { verified: true },
  },
  schedules: index ? null : { pending: 3, withErrors: 0, failedEffects: 0 },
}))
export default function Example({ pl = false }: { pl?: boolean }) {
  const [selected, setSelected] = React.useState('blog.post')
  const blog = selected === 'blog.post'
  const table = blog ? 'blog_posts' : 'forum_topics'
  const link = {
    source: table,
    column: blog ? 'coverImage' : 'forum',
    target: blog ? 'core_files' : 'forum_forums',
    targetColumn: 'id',
  }
  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4">
      <h1 className="text-2xl font-semibold">Content Engine</h1>
      <p className="text-muted-foreground text-sm">
        {pl ? 'Przykładowy raport' : 'Sample inspection'}
      </p>
      <InspectionView
        pl={pl}
        rows={rows}
        onSelect={setSelected}
        selected={selected}
        details={{
          table,
          fields: [
            { name: 'title', kind: 'text', exposed: true },
            {
              name: blog ? 'content' : 'body',
              kind: 'richText',
              exposed: true,
            },
            {
              name: link.column,
              kind: blog ? 'file' : 'container',
              exposed: true,
            },
          ],
          links: [link],
          checked: [
            { ...link, scanned: blog ? 128 : 75, missing: blog ? 0 : 2 },
          ],
        }}
      />
    </main>
  )
}
