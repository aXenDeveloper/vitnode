import {
  FolderIcon,
  FolderOpenIcon,
  MagnifyingGlassIcon,
} from "@phosphor-icons/react/ssr";
import React from "react";

import { EmptyMessage } from "./empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "./input-group";
import { TreeView, type TreeViewItem } from "./tree-view";

export interface MoveFolder {
  /** Keeps the folder visible but not selectable. Its own folders still open. */
  disabled?: boolean;
  id: string;
  name: string;
  /**
   * The folder this one is in. A folder whose parent isn't in `folders` moves
   * to the top level.
   */
  parentId?: null | string;
  /** Names of parents that `folders` leaves out, from the root down. Shown under the name. */
  path?: readonly string[];
}

interface MoveToFolderProps {
  /** Where the item is now. Shown but not selectable, with its branch open. */
  currentId?: string;
  /** Every folder in display order. `parentId` nests them to any depth. */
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

/** The typed part of a folder's name. */
const Match = ({ children, term }: { children: string; term: string }) => {
  const start = term ? children.toLowerCase().indexOf(term) : -1;
  if (start < 0) return children;
  const end = start + term.length;

  return (
    <>
      {children.slice(0, start)}
      <mark className="bg-primary/15 rounded-sm text-inherit">
        {children.slice(start, end)}
      </mark>
      {children.slice(end)}
    </>
  );
};

/** Opens with its row, or once it is the destination. */
const FolderGlyph = ({ selected }: { selected: boolean }) => (
  <span className="text-primary grid size-5 *:col-start-1 *:row-start-1 *:size-5 *:transition-opacity *:duration-150">
    <FolderIcon
      className={
        selected ? "opacity-0" : "group-aria-expanded/tree-row:opacity-0"
      }
      weight="duotone"
    />
    <FolderOpenIcon
      className={
        selected
          ? undefined
          : "opacity-0 group-aria-expanded/tree-row:opacity-100"
      }
      weight="duotone"
    />
  </span>
);

/**
 * Pick a destination from nested or flat folders. A row selects, its caret or
 * the arrow keys open it, and the search keeps the parents of each match. The
 * enclosing form owns confirmation and persistence.
 *
 * @example
 * <MoveToFolder
 *   currentId="general"
 *   folders={[
 *     { id: "community", name: "Community" },
 *     { id: "general", name: "General", parentId: "community" },
 *   ]}
 *   labels={labels}
 *   onValueChange={setDestination}
 *   value={destination}
 * />
 */
export function MoveToFolder({
  currentId,
  folders,
  labels,
  onValueChange,
  value,
}: MoveToFolderProps) {
  const listRef = React.useRef<HTMLDivElement>(null);
  const [query, setQuery] = React.useState("");
  const [height, setHeight] = React.useState<number>();
  const term = query.trim().toLowerCase();

  const byId = new Map(folders.map(folder => [folder.id, folder]));
  const children = new Map<null | string, MoveFolder[]>();
  for (const folder of folders) {
    const parent =
      folder.parentId && byId.has(folder.parentId) ? folder.parentId : null;
    children.set(parent, [...(children.get(parent) ?? []), folder]);
  }

  // A match keeps its parents for context and its own folders to move into.
  const branch = (parent: null | string, found: boolean): TreeViewItem[] =>
    (children.get(parent) ?? []).flatMap(folder => {
      const matches =
        found ||
        [...(folder.path ?? []), folder.name]
          .join(" / ")
          .toLowerCase()
          .includes(term);
      const nested = branch(folder.id, matches);
      if (!matches && !nested.length) return [];
      const current = folder.id === currentId;

      return [
        {
          children: nested,
          description: folder.path?.length ? (
            <span className="text-xs">{folder.path.join(" / ")}</span>
          ) : undefined,
          disabled: folder.disabled === true || current,
          icon: <FolderGlyph selected={!current && folder.id === value} />,
          id: folder.id,
          label: (
            // A long “current” label moves under the name instead of squeezing it.
            <span
              className="flex flex-wrap items-baseline gap-x-2"
              data-current-folder={current ? "" : undefined}
            >
              <span className="min-w-0">
                <Match term={term}>{folder.name}</Match>
              </span>
              {current && (
                <span className="text-muted-foreground text-xs font-normal">
                  {labels.current}
                </span>
              )}
            </span>
          ),
        },
      ];
    });
  const items = branch(null, false);

  const parents: string[] = [];
  for (const start of [currentId, value]) {
    let parent = start && byId.get(start)?.parentId;
    while (parent && !parents.includes(parent)) {
      parents.push(parent);
      parent = byId.get(parent)?.parentId;
    }
  }

  React.useLayoutEffect(() => {
    const list = listRef.current;
    const row = list?.querySelector<HTMLElement>("[data-current-folder]");
    if (!list || !row) return;
    const below =
      row.getBoundingClientRect().bottom - list.getBoundingClientRect().bottom;
    if (below > 0) list.scrollTop += below + list.clientHeight / 2;
  }, []);

  return (
    <fieldset className="min-w-0" data-slot="move-to-folder">
      <legend className="mb-2 text-sm font-medium">{labels.legend}</legend>
      <div className="flex flex-col gap-2">
        <InputGroup>
          <InputGroupAddon>
            <MagnifyingGlassIcon aria-hidden weight="duotone" />
          </InputGroupAddon>
          <InputGroupInput
            aria-label={labels.search}
            autoComplete="off"
            enterKeyHint="search"
            onChange={event => {
              // Results take the space the list already had, so a dialog around
              // it doesn't resize on every letter.
              if (!term) setHeight(listRef.current?.offsetHeight);
              setQuery(event.target.value);
            }}
            onKeyDown={event => {
              if (event.key === "Enter") event.preventDefault();
              if (event.key !== "ArrowDown") return;
              event.preventDefault();
              listRef.current
                ?.querySelector<HTMLElement>("[role=treeitem][tabindex='0']")
                ?.focus();
            }}
            placeholder={labels.search}
            type="search"
            value={query}
          />
        </InputGroup>
        <div
          className="flex max-h-72 flex-col overflow-y-auto overscroll-contain rounded-lg border p-1"
          ref={listRef}
          style={term ? { minHeight: height } : undefined}
        >
          {items.length === 0 && (
            <EmptyMessage
              className="m-auto"
              icon={
                term ? (
                  <MagnifyingGlassIcon aria-hidden />
                ) : (
                  <FolderIcon aria-hidden />
                )
              }
              illustration={term ? "search" : "navigation"}
              role="status"
            >
              {labels.empty}
            </EmptyMessage>
          )}
          {/* Stays mounted without results to remember the open branches. */}
          <TreeView
            aria-label={labels.legend}
            className={items.length === 0 ? "hidden" : undefined}
            defaultExpandedIds={parents}
            items={items}
            onSelect={onValueChange}
            query={term}
            selectBranches
            selectedIds={value && value !== currentId ? [value] : []}
          />
        </div>
      </div>
    </fieldset>
  );
}
