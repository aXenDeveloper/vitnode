import { ListBulletsIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { TOCItem, useActiveAnchor, useItems } from "fumadocs-core/toc";
import { TOCScrollArea } from "fumadocs-ui/components/toc";

interface ScrollSpyTocProps {
  /** Localized visible title and navigation landmark name. */
  label: string;
  /** Position and constrain the outline in the surrounding layout. */
  className?: string;
  /** Optional landmark ID for the page layout. */
  id?: string;
}

/**
 * Highlights the current section inside a Fumadocs TOCProvider.
 * Keep headings and the outline under one provider so mobile and desktop
 * navigation follow the same anchor.
 */
export const ScrollSpyToc = ({ label, className, id }: ScrollSpyTocProps) => {
  const items = useItems();
  const current = useActiveAnchor();
  if (!items.length) return null;

  return (
    <nav
      aria-label={label}
      className={cn("not-prose flex min-h-0 flex-col", className)}
      id={id}
    >
      <div className="text-foreground flex items-center gap-2 text-sm font-medium">
        <ListBulletsIcon aria-hidden className="size-4" />
        {label}
      </div>
      <TOCScrollArea>
        <ol>
          {items.map(({ id: anchor, original }) => (
            <li key={anchor}>
              <TOCItem
                aria-current={current === anchor ? "location" : undefined}
                className={cn(
                  "border-border text-muted-foreground hover:text-foreground focus-visible:ring-ring block border-s-2 py-1.5 pe-2 text-sm leading-relaxed wrap-anywhere underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-inset motion-safe:transition-colors",
                  "aria-[current=location]:border-primary aria-[current=location]:bg-accent aria-[current=location]:text-accent-foreground aria-[current=location]:font-medium",
                  original.depth <= 2
                    ? "ps-3"
                    : original.depth === 3
                      ? "ps-6"
                      : "ps-9",
                )}
                href={original.url}
              >
                {original.title}
              </TOCItem>
            </li>
          ))}
        </ol>
      </TOCScrollArea>
    </nav>
  );
};
