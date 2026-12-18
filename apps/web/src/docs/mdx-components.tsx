import type { MDXComponents } from 'mdx/types'

import { Step, Steps } from 'fumadocs-ui/components/steps'
import defaultMdxComponents from 'fumadocs-ui/mdx'

import { Callout } from './callout'
import { Card } from './card'
import { Playground, Preview } from './preview'

export const getMDXComponents = (components?: MDXComponents) =>
  ({
    ...defaultMdxComponents,
    Callout,
    Card,
    Playground,
    Preview,
    Step,
    Steps,
    ...components,
  }) satisfies MDXComponents

declare global {
  type MDXProvidedComponents = ReturnType<typeof getMDXComponents>
}
