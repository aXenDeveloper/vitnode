import React from 'react'
import { ContentExtensionOutlet } from '../../../../packages/vitnode/src/tanstack/content/extension-outlet'
import { buildContentExtensions } from '../../../../packages/vitnode/src/tanstack/content/extension-registry'
import { articleTools } from '../article-tools'

const registry = buildContentExtensions([
  { pluginId: 'demo', contentExtensions: [articleTools] },
])
export default function Example() {
  const [enabled, setEnabled] = React.useState(true)
  const title = 'A field guide to the Baltic coast'
  return (
    <main className="mx-auto max-w-2xl space-y-6 p-5">
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
        />{' '}
        Reader tools
      </label>
      <article className="space-y-4 border-t pt-6">
        <span className="text-muted-foreground text-sm">
          Field notes · 4 min read
        </span>
        <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
        <p>
          Take the morning train from Gdańsk to Hel. The first path beyond the
          station leads through the pines to the sea.
        </p>
      </article>
      {enabled && (
        <ContentExtensionOutlet
          registry={registry}
          contentTypeId="blog.post"
          itemId={1}
          title={title}
          slot="afterContent"
        />
      )}
    </main>
  )
}
