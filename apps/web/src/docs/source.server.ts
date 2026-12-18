import '@tanstack/react-start/server-only'

import type { InferPageType } from 'fumadocs-core/source'

import { CONFIG } from '@vitnode/api/lib/config'
import { loader } from 'fumadocs-core/source'

import { DOCS_ROUTE } from './shared'
import { docs } from './source'

export const source = loader({
  baseUrl: DOCS_ROUTE,
  source: docs.toFumadocsSource(),
})

export type DocsPage = InferPageType<typeof source>

// Keep MDX examples verbatim. Outside code, the step headings and labeled
// package-manager fences already carry the information in the layout.
const readableMarkdown = (text: string) => {
  const lines: string[] = []
  let fence = ''
  let packageTabs = false
  for (const line of text.split('\n')) {
    const marker = /^\s*(`{3,}|~{3,})/.exec(line)?.[1]
    if (fence || marker) {
      if (!fence) fence = marker ?? ''
      else if (marker?.startsWith(fence) && line.trim() === marker) fence = ''
      lines.push(line)
      continue
    }

    if (/^<\/?Steps?>$/.test(line)) continue
    if (line.startsWith('<Tabs groupId="package-manager"')) {
      packageTabs = true
      continue
    }
    if (packageTabs && line === '</Tabs>') {
      packageTabs = false
      continue
    }
    if (line.startsWith('<ImgDocs ')) {
      const src = / src="([^"]+)"/.exec(line)?.[1]
      const alt = / alt="([^"]*)"/.exec(line)?.[1]
      if (src && alt) {
        lines.push(`![${alt}](${new URL(src, CONFIG.web).href})`)
        continue
      }
    }
    lines.push(line)
  }
  return lines.join('\n')
}

export const getLLMText = async (page: DocsPage): Promise<string> => {
  const processed = await page.data.getText('processed')

  return `# ${page.data.title} (${page.url})\n\n${readableMarkdown(processed)}`
}
