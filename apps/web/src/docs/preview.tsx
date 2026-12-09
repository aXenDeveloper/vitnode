import { Spinner } from '@vitnode/core/components/ui/spinner'
import { cn } from 'cn'
import React from 'react'

const exampleModules = import.meta.glob<{
  default: React.ComponentType
}>('./examples/*.tsx', { eager: false })

const examples: Record<string, React.ComponentType> = Object.fromEntries(
  Object.entries(exampleModules).map(([path, load]) => [
    path.slice('./examples/'.length, -'.tsx'.length),
    React.lazy(load),
  ]),
)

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
      const load = exampleModules[`./examples/${name}.tsx`]
      if (!load) return

      // The loaded component replaces its lazy wrapper, so it renders without suspending.
      const { default: Example } = await load()
      examples[name] = Example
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
