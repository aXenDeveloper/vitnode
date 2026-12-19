import { Spinner } from '@vitnode/core/components/ui/spinner'
import { cn } from 'cn'
import React from 'react'

import type { PlaygroundProps } from './playground/shell'

const exampleModules = import.meta.glob<{
  default: React.ComponentType
}>('./examples/*.tsx', { eager: false })

const playgroundModules = import.meta.glob<{
  default: React.ComponentType<PlaygroundProps>
}>('./playground/components/*.tsx', { eager: false })

const PLAYGROUND_PREFIX = 'playground/'

const nameOf = (path: string, folder: string) =>
  path.slice(folder.length, -'.tsx'.length)

const lazyByName = <P,>(
  modules: Record<string, () => Promise<{ default: React.ComponentType<P> }>>,
  folder: string,
) =>
  Object.fromEntries(
    Object.entries(modules).map(([path, load]) => [
      nameOf(path, folder),
      React.lazy(load),
    ]),
  ) as Record<string, React.ComponentType<P>>

const examples = lazyByName(exampleModules, './examples/')
const playgrounds = lazyByName(playgroundModules, './playground/components/')

const PREVIEW_ATTRIBUTE = 'data-docs-preview'

/**
 * Loads the examples the server-rendered page shows before React hydrates it.
 * A lazy example still loading at hydration swaps its server HTML for the
 * spinner and back, which moves everything below it.
 */
export const preloadServerRenderedExamples = async () => {
  const names = new Set(
    Array.from(
      document.querySelectorAll(`[${PREVIEW_ATTRIBUTE}]`),
      (element) => element.getAttribute(PREVIEW_ATTRIBUTE) ?? '',
    ),
  )

  await Promise.all(
    Array.from(names, async (name) => {
      // The loaded component replaces its lazy wrapper, so it renders without suspending.
      if (name.startsWith(PLAYGROUND_PREFIX)) {
        const playground = name.slice(PLAYGROUND_PREFIX.length)
        const load =
          playgroundModules[`./playground/components/${playground}.tsx`]
        if (load) playgrounds[playground] = (await load()).default
        return
      }

      const load = exampleModules[`./examples/${name}.tsx`]
      if (load) examples[name] = (await load()).default
    }),
  )
}

export const Preview = ({
  className,
  name,
  withoutBackground,
}: {
  className?: string
  name: string
  withoutBackground?: boolean
}) => {
  const Example = examples[name]

  // A document naming an example that does not exist renders nothing rather
  // than throwing: a broken demo must not take the page it illustrates with it.
  if (!Example) return null

  if (withoutBackground) {
    return (
      <div
        className="[&_p]:m-0 [&_table]:my-0 [&_table]:rounded-md [&_table]:border-none [&_table]:bg-transparent"
        data-docs-preview={name}
      >
        <React.Suspense
          fallback={
            <div className="flex items-center justify-center">
              <Spinner size="xl" />
            </div>
          }
          key={name}
        >
          <Example />
        </React.Suspense>
      </div>
    )
  }

  return (
    <div
      className={cn(
        'from-fd-primary/1 bg-card/50 flex min-h-112.5 items-center justify-center rounded-xl border bg-linear-to-br p-6 *:max-w-120 [&_p]:m-0',
        className,
      )}
      data-docs-preview={name}
    >
      <React.Suspense
        fallback={
          <div className="flex items-center justify-center">
            <Spinner size="xl" />
          </div>
        }
        key={name}
      >
        <Example />
      </React.Suspense>
    </div>
  )
}

/**
 * An interactive preview with a live props table, for UI docs. `type` is the
 * same object a `TypeTable` takes, kept inline in the MDX so `.md` and
 * `llms.txt` still list every prop. `name` picks
 * `src/docs/playground/components/<name>.tsx`.
 */
export const Playground = ({
  name,
  type,
}: PlaygroundProps & { name: string }) => {
  const key = `${PLAYGROUND_PREFIX}${name}`
  const Component = playgrounds[name]

  if (!Component) return null

  return (
    <div data-docs-preview={key}>
      <React.Suspense
        fallback={
          <div className="flex min-h-112.5 items-center justify-center rounded-xl border">
            <Spinner size="xl" />
          </div>
        }
        key={key}
      >
        <Component type={type} />
      </React.Suspense>
    </div>
  )
}
