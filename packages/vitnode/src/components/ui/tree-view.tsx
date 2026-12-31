import { CaretRightIcon, CheckIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";

import { Collapsible, CollapsibleContent } from "./collapsible";
import { MovingHighlight } from "./moving-highlight";

/** One branch or selectable leaf. Row content must be non-interactive. */
export interface TreeViewItem {
  /** A non-empty list makes this row an expandable branch. */
  children?: readonly TreeViewItem[];
  /** Optional help shown below the label. */
  description?: React.ReactNode;
  /** Keeps an unavailable row discoverable without allowing selection. A disabled branch still opens. */
  disabled?: boolean;
  /** Decorative element beside the label. */
  icon?: React.ReactNode;
  /** Stable identifier unique across the entire tree. */
  id: string;
  /** Visible name. Include text for assistive technology. */
  label: React.ReactNode;
}

interface TreeViewProps {
  /** Accessible name of the tree. */
  "aria-label": string;
  /** Additional classes on the tree. */
  className?: string;
  /** Start all branches open. Defaults to false. */
  defaultExpanded?: boolean;
  /** Branches that start open, such as those holding the current item. */
  defaultExpandedIds?: readonly string[];
  /** Top-level rows in display order. */
  items: readonly TreeViewItem[];
  /** Allow independent selection of multiple leaves. */
  multiple?: boolean;
  /** Receives the activated ID. The caller owns selection. */
  onSelect: (id: string) => void;
  /**
   * The search that `items` were filtered by. While it is set, every branch
   * starts open. Clearing it brings back the branches open before the search.
   */
  query?: string;
  /** Let branches be selected too. A row then selects, and its caret or the arrow keys open it. */
  selectBranches?: boolean;
  /** IDs of selected rows, including any hidden under closed branches. */
  selectedIds?: readonly string[];
}

interface Row {
  /**
   * Leaves leave room for a caret beside branches, and under a parent whose
   * icon they would otherwise line up with.
   */
  caretRoom: boolean;
  /** Undefined on a leaf. */
  expanded?: boolean;
  item: TreeViewItem;
  level: number;
  parent?: Row;
  position: number;
  size: number;
}

const siblingRows = (
  items: readonly TreeViewItem[],
  isOpen: (id: string) => boolean,
  parent?: Row,
): Row[] => {
  const caretRoom =
    !!parent?.item.icon || items.some(item => item.children?.length);

  return items.map((item, index) => ({
    caretRoom,
    expanded: item.children?.length ? isOpen(item.id) : undefined,
    item,
    level: (parent?.level ?? 0) + 1,
    parent,
    position: index + 1,
    size: items.length,
  }));
};

/** The rows focus can reach, from top to bottom. */
const visibleRows = (
  items: readonly TreeViewItem[],
  isOpen: (id: string) => boolean,
  parent?: Row,
): Row[] =>
  siblingRows(items, isOpen, parent).flatMap(row => [
    row,
    ...(row.expanded ? visibleRows(row.item.children ?? [], isOpen, row) : []),
  ]);

/** Keeps a leaving branch on screen while it folds, out of reach of focus and assistive technology. */
const BranchPanel = ({
  animated,
  children,
  open,
}: {
  animated: boolean;
  children: React.ReactNode;
  open: boolean;
}) => (
  <Collapsible open={open} role="none">
    <CollapsibleContent
      aria-hidden={!open}
      className={cn(
        "h-(--collapsible-panel-height) overflow-hidden data-ending-style:h-0 data-ending-style:opacity-0 data-starting-style:h-0 data-starting-style:opacity-0",
        animated
          ? "ease-fluid transition-[height,opacity] duration-(--motion-collapse) motion-reduce:transition-[opacity]"
          : "transition-none",
      )}
      inert={!open}
      role="none"
    >
      <div className="flex flex-col gap-0.5 pt-0.5" role="none">
        {children}
      </div>
    </CollapsibleContent>
  </Collapsible>
);

/**
 * Browse nested groups and select their leaves with one tab stop. Arrows
 * navigate visible rows, letters jump to a row, Enter and Space toggle
 * branches or activate leaves.
 * @example
 * <TreeView aria-label="Pages" items={pages} selectedIds={[page]} onSelect={setPage} />
 */
export const TreeView = ({
  "aria-label": label,
  className,
  defaultExpanded = false,
  defaultExpandedIds,
  items,
  multiple,
  onSelect,
  query = "",
  selectBranches = false,
  selectedIds,
}: TreeViewProps) => {
  const id = React.useId();
  const [expanded, setExpanded] = React.useState(
    () => new Map(defaultExpandedIds?.map(branch => [branch, true])),
  );
  const [found, setFound] = React.useState(new Map<string, boolean>());
  const [focused, setFocused] = React.useState<null | string>(null);
  // Only a toggle folds a branch. The first render and a search show theirs at once.
  const [animated, setAnimated] = React.useState(false);
  const [lastQuery, setLastQuery] = React.useState(query);
  if (query !== lastQuery) {
    setLastQuery(query);
    setFound(new Map());
    setAnimated(false);
  }

  const isOpen = (branch: string) =>
    query
      ? (found.get(branch) ?? true)
      : (expanded.get(branch) ?? defaultExpanded);
  const rows = visibleRows(items, isOpen);
  const selected = new Set(selectedIds);
  const active =
    rows.find(row => row.item.id === focused) ??
    rows.find(row => selected.has(row.item.id)) ??
    rows[0];

  const toggle = ({ expanded: open, item }: Row) => {
    setAnimated(true);
    (query ? setFound : setExpanded)(current =>
      new Map(current).set(item.id, !open),
    );
  };
  const activate = (row: Row) => {
    const { expanded: open, item } = row;
    if (open !== undefined && (!selectBranches || item.disabled)) toggle(row);
    else if (!item.disabled) onSelect(item.id);
  };
  const rowId = (row: Row) => `${id}-${row.item.id}`;

  const navigate = (event: React.KeyboardEvent<HTMLDivElement>, row: Row) => {
    const index = rows.findIndex(other => other.item.id === row.item.id);
    const focus = (next?: Row) => {
      if (next) document.getElementById(rowId(next))?.focus();
    };
    switch (event.key) {
      case "Home":
        focus(rows[0]);
        break;
      case "End":
        focus(rows.at(-1));
        break;
      case "ArrowUp":
        focus(rows[index - 1]);
        break;
      case "ArrowDown":
        focus(rows[index + 1]);
        break;
      case "ArrowLeft":
      case "ArrowRight": {
        const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
        if ((event.key === "ArrowRight") !== rtl) {
          if (row.expanded) focus(rows[index + 1]);
          else if (row.expanded === false) toggle(row);
        } else if (row.expanded) toggle(row);
        else focus(row.parent);
        break;
      }
      case "Enter":
      case " ":
        if (!event.repeat) activate(row);
        break;
      default: {
        if (
          event.key.length !== 1 ||
          event.altKey ||
          event.ctrlKey ||
          event.metaKey
        ) {
          return;
        }
        const letter = event.key.toLowerCase();
        const next = [...rows.slice(index + 1), ...rows.slice(0, index)].find(
          other =>
            document
              .getElementById(rowId(other))
              ?.querySelector("[data-slot=tree-view-label]")
              ?.textContent.trim()
              .toLowerCase()
              .startsWith(letter),
        );
        focus(next);
      }
    }
    event.preventDefault();
  };

  const renderRow = (row: Row) => {
    const { caretRoom, expanded: open, item, level, position, size } = row;
    const leaf = open === undefined;
    const selectable = leaf || selectBranches;
    const disabled = selectable && item.disabled;
    const picked = selectable && selected.has(item.id);

    return (
      <div
        aria-disabled={disabled}
        aria-expanded={open}
        aria-level={level}
        aria-posinset={position}
        aria-selected={selectable ? picked : undefined}
        aria-setsize={size}
        className={cn(
          "group/tree-row focus-visible:ring-ring pointer-events-auto flex min-h-9 min-w-0 items-center gap-2 rounded-lg py-1.5 pe-2 text-sm outline-none select-none focus-visible:ring-2 focus-visible:ring-inset pointer-coarse:min-h-11",
          disabled && leaf
            ? "cursor-not-allowed"
            : "active:bg-accent active:text-accent-foreground cursor-pointer",
          picked && "bg-accent text-accent-foreground",
        )}
        data-slot="tree-view-item"
        id={rowId(row)}
        onClick={event => {
          event.currentTarget.focus();
          activate(row);
        }}
        onFocus={() => {
          setFocused(item.id);
        }}
        onKeyDown={event => {
          navigate(event, row);
        }}
        role="treeitem"
        style={{
          paddingInlineStart: `calc(0.5rem + min(${String((level - 1) * 1.25)}rem, 35%))`,
        }}
        tabIndex={active?.item.id === item.id ? 0 : -1}
      >
        {leaf ? (
          caretRoom && <span aria-hidden="true" className="size-4 shrink-0" />
        ) : (
          <span
            aria-hidden="true"
            className={cn(
              "text-muted-foreground shrink-0",
              selectBranches &&
                "hover:text-foreground hover:bg-foreground/10 -m-1.5 rounded-md p-1.5 pointer-coarse:-m-3.5 pointer-coarse:p-3.5",
            )}
            onClick={event => {
              if (!selectBranches) return;
              event.stopPropagation();
              toggle(row);
            }}
          >
            <CaretRightIcon
              className={cn(
                "size-4",
                animated &&
                  "ease-fluid transition-transform duration-(--motion-collapse) motion-reduce:transition-none",
                open ? "rotate-90" : "rtl:rotate-180",
              )}
            />
          </span>
        )}
        <span
          className={cn(
            "flex min-w-0 flex-1 items-center gap-2",
            disabled && "opacity-60",
          )}
        >
          {item.icon ? (
            <span aria-hidden="true" className="shrink-0">
              {item.icon}
            </span>
          ) : null}
          <span className="flex min-w-0 flex-1 flex-col gap-0.5 wrap-anywhere">
            <span
              className={
                leaf || selectBranches ? "font-medium" : "font-semibold"
              }
              data-slot="tree-view-label"
            >
              {item.label}
            </span>
            {item.description ? (
              <span className="text-muted-foreground leading-relaxed">
                {item.description}
              </span>
            ) : null}
          </span>
          {selectable ? (
            <span
              aria-hidden="true"
              className={cn(
                "bg-background border-input ease-fluid grid size-5 shrink-0 place-items-center border transition-[background-color,border-color] duration-150",
                multiple ? "rounded-[5px]" : "rounded-full",
                picked && "border-primary bg-primary text-primary-foreground",
              )}
            >
              <CheckIcon
                aria-hidden="true"
                className={cn(
                  "ease-fluid size-3.5 transition-[opacity,scale] duration-150",
                  picked ? "opacity-100" : "opacity-0 motion-safe:scale-75",
                )}
              />
            </span>
          ) : null}
        </span>
      </div>
    );
  };

  const renderLevel = (
    siblings: readonly TreeViewItem[],
    parent?: Row,
  ): React.ReactNode =>
    siblingRows(siblings, isOpen, parent).map(row => (
      <div key={row.item.id} role="none">
        {renderRow(row)}
        {row.expanded === undefined ? null : (
          <BranchPanel animated={animated} open={row.expanded}>
            {renderLevel(row.item.children ?? [], row)}
          </BranchPanel>
        )}
      </div>
    ));

  return (
    <div
      aria-label={label}
      aria-multiselectable={multiple}
      className={cn(
        "relative isolate flex min-w-0 flex-col gap-0.5",
        // The gaps belong to the tree, so the highlight crosses them.
        "[&_[role=none]]:pointer-events-none",
        className,
      )}
      data-slot="tree-view"
      role="tree"
    >
      <MovingHighlight
        className="bg-accent rounded-lg"
        hover="[role=treeitem]:not([aria-disabled=true]:not([aria-expanded]))"
        slot="tree-view-highlight"
      />
      {renderLevel(items)}
    </div>
  );
};
