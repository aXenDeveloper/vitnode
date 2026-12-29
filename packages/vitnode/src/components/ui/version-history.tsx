import type { ReactElement, ReactNode } from "react";

import { useRender } from "@base-ui/react/use-render";
import { cn } from "cn";

/** One link in a document's revision timeline. */
export interface VersionHistoryEntry {
  /** Stable identifier unique within the document. */
  id: number | string;
  /** Version number or short revision title. */
  label: ReactNode;
  /** A native anchor or router link. The timeline supplies its children. */
  link: ReactElement;
  /** Localized timestamp, author or change summary. */
  metadata?: ReactNode;
  /** Optional publication status, independent of the revision being viewed. */
  status?: ReactNode;
}

const VersionLink = ({
  current,
  entry,
}: {
  current: boolean;
  entry: VersionHistoryEntry;
}) =>
  useRender({
    defaultTagName: "a",
    render: entry.link,
    props: {
      "aria-current": current ? "page" : undefined,
      className: cn(
        "ease-fluid hover:bg-foreground/5 hover:text-foreground focus-visible:ring-ring active:bg-foreground/10 flex min-h-11 min-w-0 flex-1 flex-col justify-center gap-0.5 rounded-lg px-2 py-2 text-sm wrap-anywhere transition-colors duration-150 outline-none focus-visible:ring-2 motion-reduce:transition-none",
        current ? "bg-muted text-foreground" : "text-foreground",
      ),
      children: (
        <>
          <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <span className="min-w-0 font-medium tabular-nums underline-offset-4 hover:underline">
              {entry.label}
            </span>
            {entry.status}
          </span>
          {entry.metadata != null ? (
            <span className="text-muted-foreground text-sm leading-relaxed">
              {entry.metadata}
            </span>
          ) : null}
        </>
      ),
    },
  });

/**
 * An ordered timeline of revision links. Only the displayed revision is
 * marked as the current page, even when a newer revision is available.
 *
 * @example
 * <VersionHistory
 *   currentId={1}
 *   entries={[{ id: 1, label: "Version 1", link: <a href="/terms/versions/1" /> }]}
 * />
 */
export const VersionHistory = ({
  className,
  currentId,
  empty = null,
  entries,
}: {
  /** Classes for the ordered list, for example a height limit in a sidebar. */
  className?: string;
  /** ID of the revision on screen. Omit on an overview page. */
  currentId?: number | string;
  /** Content to show in place of an empty list. */
  empty?: ReactNode;
  /** Visible revisions in display order. */
  entries: readonly VersionHistoryEntry[];
}) => {
  if (entries.length === 0) return <>{empty}</>;

  return (
    <ol
      className={cn("flex min-w-0 flex-col", className)}
      data-slot="version-history"
    >
      {entries.map(entry => {
        const current = entry.id === currentId;

        return (
          <li className="group/revision flex min-w-0 gap-1" key={entry.id}>
            <span
              aria-hidden="true"
              className="flex w-4 shrink-0 flex-col items-center gap-1"
            >
              <span className="bg-border w-px flex-1 group-first/revision:invisible" />
              <span
                className={cn(
                  "size-2 rounded-full",
                  current
                    ? "bg-foreground ring-foreground/10 ring-4"
                    : "border-muted-foreground/60 border",
                )}
              />
              <span className="bg-border w-px flex-1 group-last/revision:invisible" />
            </span>
            <VersionLink current={current} entry={entry} />
          </li>
        );
      })}
    </ol>
  );
};
