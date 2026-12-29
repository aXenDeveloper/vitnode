import type { ReactNode } from "react";

import {
  ListBulletsIcon,
  MagnifyingGlassMinusIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { useState } from "react";

import { EmptyMessage } from "./empty";
import { Input } from "./input";
import { Switch } from "./switch";

/** One visible log record. Pass only text the viewer may read and search. */
export interface RunLogEntry {
  /** Stable identifier across updates. */
  id: number | string;
  /** Timestamp formatted in the viewer’s locale. */
  timestamp: ReactNode;
  /** Origin of the message, such as a plugin or job name. */
  source: string;
  /** Plain text, including any line breaks. */
  message: string;
  /** Visible severity label or badge. */
  status: ReactNode;
  /** Include the record when filtering for failures. */
  isError: boolean;
  /** Optional controls for inspecting this record. */
  actions?: ReactNode;
}

/**
 * Browse a snapshot of run output in the supplied order. Search and error
 * filtering apply only to the current entries and persist across updates.
 *
 * @example
 * <RunLogs entries={entries} labels={labels} />
 */
export function RunLogs({
  entries,
  labels,
  actions,
}: {
  /** Current page of output. The caller owns paging and refresh. */
  entries: readonly RunLogEntry[];
  /** Localized labels for the list, filters and empty states. */
  labels: {
    title: string;
    search: string;
    errorsOnly: string;
    empty: string;
    noMatches: string;
  };
  /** Optional controls beside the filters, such as a refresh button. */
  actions?: ReactNode;
}) {
  const [query, setQuery] = useState("");
  const [errorsOnly, setErrorsOnly] = useState(false);
  const term = query.trim().toLowerCase();
  const visible = entries.filter(
    entry =>
      (!errorsOnly || entry.isError) &&
      (!term ||
        entry.source.toLowerCase().includes(term) ||
        entry.message.toLowerCase().includes(term)),
  );

  return (
    <section
      aria-label={labels.title}
      className="bg-card text-card-foreground @container min-w-0 overflow-hidden rounded-xl border"
      data-slot="run-logs"
    >
      <div className="flex flex-wrap items-center gap-4 border-b p-3">
        <Input
          aria-label={labels.search}
          className="min-w-0 flex-1 basis-52"
          onChange={event => {
            setQuery(event.target.value);
          }}
          placeholder={labels.search}
          type="search"
          value={query}
        />
        <div className="flex items-center gap-2 text-sm font-medium">
          <Switch
            aria-label={labels.errorsOnly}
            checked={errorsOnly}
            onCheckedChange={setErrorsOnly}
            size="sm"
          />
          {labels.errorsOnly}
        </div>
        {actions}
      </div>
      {visible.length ? (
        <ol className="divide-y">
          {visible.map(entry => (
            <li
              className={cn(
                "flex items-start gap-3 border-s-2 px-3 py-2",
                entry.isError
                  ? "border-s-destructive bg-destructive/5 text-foreground"
                  : "border-s-transparent",
              )}
              key={entry.id}
            >
              <div className="flex min-w-0 flex-1 flex-col gap-1 @3xl:flex-row @3xl:items-baseline @3xl:gap-4">
                <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 @3xl:w-96 @3xl:shrink-0">
                  <span className="text-muted-foreground font-mono text-xs tabular-nums">
                    {entry.timestamp}
                  </span>
                  {entry.status}
                  <span className="text-muted-foreground min-w-0 text-sm wrap-anywhere">
                    {entry.source}
                  </span>
                </div>
                <pre className="min-w-0 flex-1 font-mono text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap">
                  {entry.message}
                </pre>
              </div>
              {entry.actions}
            </li>
          ))}
        </ol>
      ) : (
        <EmptyMessage
          role="status"
          illustration={entries.length ? "search" : "history"}
          icon={
            entries.length ? (
              <MagnifyingGlassMinusIcon aria-hidden />
            ) : (
              <ListBulletsIcon aria-hidden />
            )
          }
        >
          {entries.length ? labels.noMatches : labels.empty}
        </EmptyMessage>
      )}
    </section>
  );
}
