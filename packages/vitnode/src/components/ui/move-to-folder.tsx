import {
  FolderIcon,
  FolderOpenIcon,
  MagnifyingGlassIcon,
} from "@phosphor-icons/react/ssr";
import React from "react";

import { EmptyMessage } from "./empty";
import { Input } from "./input";

export interface MoveFolder {
  id: string;
  name: string;
  /** Ancestor names, from the root to the immediate parent. */
  path?: readonly string[];
}

interface MoveToFolderProps {
  currentId?: string;
  folders: readonly MoveFolder[];
  labels: {
    current: string;
    empty: string;
    legend: string;
    search: string;
  };
  onValueChange: (id: string) => void;
  value?: string;
}

/** Select a destination. The enclosing form owns confirmation and persistence. */
export function MoveToFolder({
  currentId,
  folders,
  labels,
  onValueChange,
  value,
}: MoveToFolderProps) {
  const name = React.useId();
  const [query, setQuery] = React.useState("");
  const term = query.trim().toLowerCase();
  const matches = folders.filter(folder =>
    [...(folder.path ?? []), folder.name]
      .join(" / ")
      .toLowerCase()
      .includes(term),
  );

  return (
    <fieldset
      className="flex min-w-0 flex-col gap-2"
      data-slot="move-to-folder"
    >
      <legend className="mb-2 text-sm font-medium">{labels.legend}</legend>
      <div className="relative">
        <MagnifyingGlassIcon
          aria-hidden="true"
          className="text-muted-foreground pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2"
        />
        <Input
          aria-label={labels.search}
          className="ps-9"
          onChange={event => setQuery(event.target.value)}
          onKeyDown={event => {
            if (event.key === "Enter") event.preventDefault();
          }}
          placeholder={labels.search}
          type="search"
          value={query}
        />
      </div>
      <div className="max-h-60 overflow-y-auto overscroll-contain rounded-lg border p-1">
        {matches.length === 0 && (
          <EmptyMessage
            role="status"
            illustration={term ? "search" : "navigation"}
            icon={
              term ? (
                <MagnifyingGlassIcon aria-hidden />
              ) : (
                <FolderIcon aria-hidden />
              )
            }
          >
            {labels.empty}
          </EmptyMessage>
        )}
        {matches.map(folder => {
          const current = currentId === folder.id;
          const selected = !current && value === folder.id;
          const Icon = selected ? FolderOpenIcon : FolderIcon;

          return (
            <label
              className="hover:bg-muted has-checked:bg-primary/10 has-focus-visible:ring-ring flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-sm has-focus-visible:ring-2 has-focus-visible:ring-inset has-disabled:cursor-default has-disabled:opacity-60"
              key={folder.id}
            >
              <Icon
                aria-hidden="true"
                className="text-primary size-5 shrink-0"
                weight="duotone"
              />
              <span className="min-w-0 flex-1 wrap-anywhere">
                <span className="block font-medium">{folder.name}</span>
                {folder.path?.length ? (
                  <span className="text-muted-foreground block text-xs">
                    {folder.path.join(" / ")}
                  </span>
                ) : null}
              </span>
              {current && (
                <span className="text-muted-foreground text-xs">
                  {labels.current}
                </span>
              )}
              <input
                checked={selected}
                className="accent-primary size-4 shrink-0"
                disabled={current}
                name={name}
                onChange={() => onValueChange(folder.id)}
                type="radio"
                value={folder.id}
              />
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
