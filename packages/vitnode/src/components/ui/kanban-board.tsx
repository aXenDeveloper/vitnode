import { TrayIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";

import { EmptyMessage } from "./empty";

export interface KanbanBoardProps<Item, Status extends string> {
  label: string;
  className?: string;
  columns: readonly { id: Status; label: string }[];
  items: readonly Item[];
  getKey: (item: Item) => React.Key;
  getColumn: (item: Item) => Status;
  renderCard: (item: Item) => React.ReactNode;
  empty?: React.ReactNode;
  disabled?: boolean;
  /** Return an action label for each permitted destination. Omit to use column labels. */
  moveLabel?: (item: Item, destination: Status) => string | undefined;
  /** The caller owns persistence and updates the item column on success. */
  onMove?: (item: Item, destination: Status) => void;
}

/**
 * A controlled status board. Each allowed drag also has a keyboard and touch
 * action. After an action moves a card, focus follows it to the new column.
 */
export function KanbanBoard<Item, Status extends string>({
  label,
  className,
  columns,
  items,
  getKey,
  getColumn,
  renderCard,
  empty,
  disabled,
  moveLabel,
  onMove,
}: KanbanBoardProps<Item, Status>) {
  const [dragging, setDragging] = React.useState<React.Key | null>(null);
  const cards = React.useRef(new Map<React.Key, HTMLLIElement>());
  const moved = React.useRef<null | {
    from: Status;
    key: React.Key;
    scroll: boolean;
  }>(null);
  const source = items.find(item => getKey(item) === dragging);
  const action = (item: Item, column: (typeof columns)[number]) => {
    if (!onMove || column.id === getColumn(item)) return;

    return moveLabel ? moveLabel(item, column.id) : column.label;
  };

  // The card remounts in its new column, which drops focus from the button.
  React.useLayoutEffect(() => {
    if (!moved.current) return;
    const { from, key, scroll } = moved.current;
    const item = items.find(candidate => getKey(candidate) === key);
    if (item !== undefined && getColumn(item) === from) return;
    moved.current = null;
    if (document.activeElement && document.activeElement !== document.body)
      return;
    cards.current.get(key)?.focus({ preventScroll: !scroll });
  }, [getColumn, getKey, items]);

  return (
    <section
      aria-label={label}
      data-slot="kanban-board"
      tabIndex={0}
      className={cn(
        "focus-visible:ring-ring grid auto-cols-[minmax(min(16rem,85%),1fr)] grid-flow-col gap-3 overflow-x-auto rounded-xl p-1 focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset",
        className,
      )}
    >
      {columns.map(column => {
        const columnItems = items.filter(item => getColumn(item) === column.id);
        const accepts =
          !disabled && source !== undefined && !!action(source, column);

        return (
          <section
            key={column.id}
            aria-label={column.label}
            data-slot="kanban-column"
            className={cn(
              "bg-muted/70 flex min-w-0 flex-col gap-2 rounded-xl border p-2",
              accepts && "border-primary bg-primary/5",
            )}
            onDragOver={event => {
              if (accepts) event.preventDefault();
            }}
            onDrop={event => {
              if (!accepts || source === undefined) return;
              event.preventDefault();
              setDragging(null);
              onMove?.(source, column.id);
            }}
          >
            <h2 className="flex items-center justify-between gap-2 px-1 py-2 text-sm font-semibold">
              {column.label}
              <span className="bg-background text-muted-foreground rounded-full px-2 text-xs tabular-nums">
                {columnItems.length}
              </span>
            </h2>
            {columnItems.length === 0 && empty != null && (
              <EmptyMessage
                className="rounded-lg border border-dashed"
                illustration="list"
                icon={<TrayIcon aria-hidden weight="duotone" />}
              >
                {empty}
              </EmptyMessage>
            )}
            <ul className="grid gap-2">
              {columnItems.map(item => {
                const key = getKey(item);
                const moves = columns.flatMap(target => {
                  const title = action(item, target);

                  return title ? [{ id: target.id, title }] : [];
                });

                return (
                  <li
                    key={key}
                    ref={node => {
                      if (!node) return;
                      cards.current.set(key, node);

                      return () => {
                        if (cards.current.get(key) === node)
                          cards.current.delete(key);
                      };
                    }}
                    tabIndex={-1}
                    data-slot="kanban-card"
                    className={cn(
                      "bg-card text-card-foreground focus-visible:ring-ring min-w-0 rounded-lg border wrap-anywhere shadow-sm focus-visible:ring-2 focus-visible:outline-none",
                      !disabled &&
                        moves.length > 0 &&
                        "cursor-grab active:cursor-grabbing",
                      dragging === key && "opacity-60",
                    )}
                    draggable={!disabled && moves.length > 0}
                    onDragStart={event => {
                      if (disabled || !moves.length) {
                        event.preventDefault();
                        return;
                      }
                      if (event.dataTransfer) {
                        event.dataTransfer.effectAllowed = "move";
                        event.dataTransfer.setData("text/plain", String(key));
                      }
                      setDragging(key);
                    }}
                    onDragEnd={() => setDragging(null)}
                  >
                    {renderCard(item)}
                    {moves.length > 0 && (
                      <div className="flex flex-wrap gap-1 border-t p-1">
                        {moves.map(move => (
                          <button
                            key={move.id}
                            type="button"
                            disabled={disabled}
                            className="text-muted-foreground hover:bg-muted hover:text-foreground rounded-md px-2 py-1.5 text-xs font-medium disabled:opacity-50 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                            onClick={event => {
                              moved.current = {
                                from: getColumn(item),
                                key,
                                // Keyboard clicks have no pointer detail.
                                scroll: event.detail === 0,
                              };
                              onMove?.(item, move.id);
                            }}
                          >
                            {move.title}
                          </button>
                        ))}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </section>
  );
}
