import {
  ArrowLeftIcon as ArrowLeft,
  ArrowRightIcon as ArrowRight,
} from '@phosphor-icons/react/ssr'
import { sharedItemPart } from '@vitnode/core/tanstack/view-transitions'
import { usePathname } from 'fumadocs-core/framework'
import Link from 'fumadocs-core/link'
import { findNeighbour } from 'fumadocs-core/page-tree'
import { useTreeContext } from 'fumadocs-ui/contexts/tree'

export const DocsPageFooter = () => {
  const { full } = useTreeContext()
  const { next, previous } = findNeighbour(full, usePathname())

  if (!(next || previous)) return null

  return (
    <nav
      aria-label="Previous and next page"
      className="mt-10 flex flex-col gap-4"
    >
      {next && (
        <Link
          className="group border-border bg-card text-card-foreground hover:border-input ease-fluid flex items-center justify-between gap-4 rounded-xl border p-4 shadow-xs transition-[border-color,box-shadow] duration-150 hover:shadow-sm"
          data-page-transition="forward"
          href={next.url}
          rel="next"
        >
          <span className="flex min-w-0 flex-col gap-1">
            <span className="text-fd-primary text-sm font-medium">Next up</span>
            <span
              className="text-card-foreground w-fit text-base font-medium text-balance"
              {...sharedItemPart(next.url, 'title')}
            >
              {next.name}
            </span>
            {next.description && (
              <span className="text-fd-muted-foreground text-sm leading-relaxed text-pretty">
                {next.description}
              </span>
            )}
          </span>
          <ArrowRight
            aria-hidden="true"
            className="text-fd-primary size-5 shrink-0 ease-fluid motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5"
          />
        </Link>
      )}
      {previous && (
        <Link
          className="text-fd-muted-foreground hover:text-fd-foreground inline-flex min-h-11 items-center gap-2 self-start text-sm underline-offset-4 transition-colors hover:underline"
          href={previous.url}
          rel="prev"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          <span {...sharedItemPart(previous.url, 'title')}>
            {previous.name}
          </span>
        </Link>
      )}
    </nav>
  )
}
