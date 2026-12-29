import { CaretRightIcon, CheckIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";

/** One branch or selectable leaf. Row content must be non-interactive. */
export interface TreeViewItem {
  /** A non-empty list makes this row an expandable branch. */
  children?: readonly TreeViewItem[];
  /** Optional help shown below the label. */
  description?: React.ReactNode;
  /** Keeps an unavailable leaf discoverable without allowing selection. */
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
  /** Top-level rows in display order. */
  items: readonly TreeViewItem[];
  /** Allow independent selection of multiple leaves. */
  multiple?: boolean;
  /** Receives the activated leaf ID. The caller owns selection. */
  onSelect: (id: string) => void;
  /** IDs of selected leaves, including any hidden under closed branches. */
  selectedIds?: readonly string[];
}

interface Row {
  expanded?: boolean;
  item: TreeViewItem;
  level: number;
  parent: number;
  position: number;
  size: number;
}

// Use the same preorder for focus movement and rendering. Indices stay local
// to this render, while focus and expansion follow IDs across filtering.
const visibleRows = (
  items: readonly TreeViewItem[],
  expanded: ReadonlyMap<string, boolean>,
  defaultExpanded: boolean,
) => {
  const rows: Row[] = [];
  const visit = (
    siblings: readonly TreeViewItem[],
    parent: number,
    level: number,
  ) => {
    siblings.forEach((item, index) => {
      const open = item.children?.length
        ? (expanded.get(item.id) ?? defaultExpanded)
        : undefined;
      const at = rows.length;
      rows.push({
        expanded: open,
        item,
        level,
        parent,
        position: index + 1,
        size: siblings.length,
      });
      if (open && item.children) visit(item.children, at, level + 1);
    });
  };
  visit(items, -1, 1);

  return rows;
};

/**
 * Browse nested groups and select their leaves with one tab stop. Arrows
 * navigate visible rows, Enter and Space toggle branches or activate leaves.
 * @example
 * <TreeView aria-label="Pages" items={pages} selectedIds={[page]} onSelect={setPage} />
 */
export const TreeView = ({
  "aria-label": label,
  className,
  defaultExpanded = false,
  items,
  multiple,
  onSelect,
  selectedIds,
}: TreeViewProps) => {
  const [expanded, setExpanded] = React.useState(new Map<string, boolean>());
  const [focused, setFocused] = React.useState<null | string>(null);
  const rows = visibleRows(items, expanded, defaultExpanded);
  const selected = new Set(selectedIds);
  const active =
    rows.find(row => row.item.id === focused) ??
    rows.find(row => selected.has(row.item.id)) ??
    rows[0];

  const activate = ({ expanded: open, item }: Row) => {
    if (open !== undefined) {
      setExpanded(current => new Map(current).set(item.id, !open));
    } else if (!item.disabled) onSelect(item.id);
  };

  const navigate = (
    event: React.KeyboardEvent<HTMLDivElement>,
    row: Row,
    index: number,
  ) => {
    const focus = (at: number) => {
      if (at < 0 || at >= rows.length) return;
      const next = event.currentTarget.parentElement?.children.item(at);
      if (next instanceof HTMLElement) next.focus();
    };
    switch (event.key) {
      case "Home":
        focus(0);
        break;
      case "End":
        focus(rows.length - 1);
        break;
      case "ArrowUp":
        focus(index - 1);
        break;
      case "ArrowDown":
        focus(index + 1);
        break;
      case "ArrowLeft":
      case "ArrowRight": {
        const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
        if ((event.key === "ArrowRight") !== rtl) {
          if (row.expanded) focus(index + 1);
          else if (row.expanded === false) activate(row);
        } else if (row.expanded) activate(row);
        else if (row.parent >= 0) focus(row.parent);
        break;
      }
      case "Enter":
      case " ":
        if (!event.repeat) activate(row);
        break;
      default:
        return;
    }
    event.preventDefault();
  };

  return (
    <div
      aria-label={label}
      aria-multiselectable={multiple}
      className={cn("flex min-w-0 flex-col gap-1", className)}
      data-slot="tree-view"
      role="tree"
    >
      {rows.map((row, index) => {
        const { expanded: open, item, level, position, size } = row;
        const leaf = open === undefined;
        const disabled = leaf && item.disabled;
        const picked = leaf && selected.has(item.id);

        return (
          <div
            aria-disabled={disabled || undefined}
            aria-expanded={open}
            aria-level={level}
            aria-posinset={position}
            aria-selected={leaf ? picked : undefined}
            aria-setsize={size}
            className={cn(
              "focus-visible:ring-ring flex min-h-9 min-w-0 items-center gap-2 rounded-lg px-2 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset pointer-coarse:min-h-11",
              disabled
                ? "cursor-not-allowed opacity-50"
                : "hover:bg-accent hover:text-accent-foreground active:bg-accent active:text-accent-foreground cursor-pointer",
              picked && "bg-accent text-accent-foreground",
            )}
            data-slot="tree-view-item"
            key={item.id}
            onClick={event => {
              event.currentTarget.focus();
              activate(row);
            }}
            onFocus={() => {
              setFocused(item.id);
            }}
            onKeyDown={event => {
              navigate(event, row, index);
            }}
            role="treeitem"
            style={{ marginInlineStart: `min(${String(level - 1)}rem, 35%)` }}
            tabIndex={active === row ? 0 : -1}
          >
            {leaf ? null : (
              <CaretRightIcon
                aria-hidden="true"
                className={cn(
                  "text-muted-foreground size-4 shrink-0 motion-safe:transition-transform motion-safe:duration-150",
                  open ? "rotate-90" : "rtl:rotate-180",
                )}
              />
            )}
            {item.icon ? (
              <span aria-hidden="true" className="shrink-0">
                {item.icon}
              </span>
            ) : null}
            <span className="flex min-w-0 flex-1 flex-col gap-0.5 wrap-anywhere">
              <span className={leaf ? "font-medium" : "font-semibold"}>
                {item.label}
              </span>
              {item.description ? (
                <span className="text-muted-foreground leading-relaxed">
                  {item.description}
                </span>
              ) : null}
            </span>
            {leaf ? (
              <span
                aria-hidden="true"
                className={cn(
                  "grid size-5 shrink-0 place-items-center border",
                  multiple ? "rounded-md" : "rounded-full",
                  picked && "border-primary bg-primary text-primary-foreground",
                )}
              >
                {picked ? (
                  <CheckIcon aria-hidden="true" className="size-3.5" />
                ) : null}
              </span>
            ) : null}
          </div>
        );
      })}
    </div>
  );
};
