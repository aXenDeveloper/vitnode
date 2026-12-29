import { rectSortingStrategy, SortableContext } from "@dnd-kit/sortable";
import { PencilIcon, SquaresFourIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { useStableIds } from "@/lib/dnd/use-stable-ids";

import { useDashboardBoard } from "./board-context";
import { DropPlaceholder, IncomingPlaceholder } from "./drop-placeholder";
import { DashboardPanelActions } from "./edit-actions";
import { widthOf } from "./geometry";
import { INCOMING_ID } from "./incoming";
import { LayoutTools } from "./layout-tools";
import { gridClasses } from "./span-classes";
import { WidgetCard } from "./widget-card";
import { WidgetPanel } from "./widget-panel";
import { WidgetPropertiesPanel } from "./widget-properties";

const EmptyBoard = ({ onEdit }: { onEdit: () => void }) => {
  const t = useTranslations("admin.dashboard.widgets");

  return (
    <Empty size="lg" className="border">
      <EmptyHeader>
        <EmptyMedia variant="icon" illustration="dashboard">
          <SquaresFourIcon aria-hidden weight="duotone" />
        </EmptyMedia>
        <EmptyTitle>{t("empty_title")}</EmptyTitle>
        <EmptyDescription>{t("empty_desc")}</EmptyDescription>
      </EmptyHeader>
      <Button onClick={onEdit} size="sm">
        <PencilIcon aria-hidden weight="duotone" />
        {t("edit")}
      </Button>
    </Empty>
  );
};

/** The board's 12 tracks, with the selected widget's share marked. */
const ColumnRuler = ({ filled }: { filled: number }) => (
  <div aria-hidden className="mb-3 hidden grid-cols-12 gap-1 @2xl/board:grid">
    {Array.from({ length: 12 }, (_, i) => (
      <span
        className={cn(
          "h-1 rounded-full transition-colors duration-150",
          i < filled ? "bg-primary" : "bg-muted",
        )}
        key={i}
      />
    ))}
  </div>
);

/** The cards themselves. While `editing` they can be picked up and dropped. */
const Board = ({ editing }: { editing: boolean }) => {
  const {
    arrivingId,
    dispatch,
    gridRef,
    incoming,
    isEditing,
    placed,
    preview,
    select,
    selected,
  } = useDashboardBoard();
  const placedIds = placed.map(widget => widget.instanceId);
  const sortableIds = useStableIds(
    incoming === null
      ? placedIds
      : placedIds.toSpliced(incoming.index, 0, INCOMING_ID),
  );
  const incomingSlot =
    incoming === null ? null : (
      <IncomingPlaceholder key={INCOMING_ID} widget={incoming.widget} />
    );

  return (
    <SortableContext items={sortableIds} strategy={rectSortingStrategy}>
      <div
        className={cn(
          "@container/board mx-auto w-full",
          editing && "max-lg:pb-[calc(48dvh+var(--mobile-nav-offset,0px))]",
          preview === "phone" && "max-w-96",
          preview === "tablet" && "max-w-3xl",
        )}
      >
        {editing && <ColumnRuler filled={selected ? widthOf(selected) : 0} />}
        <div
          inert={isEditing && !editing}
          className={gridClasses}
          ref={gridRef}
        >
          {placed.map((widget, index) => (
            <React.Fragment key={widget.instanceId}>
              {incoming?.index === index ? incomingSlot : null}
              <WidgetCard
                isArriving={widget.instanceId === arrivingId}
                isEditing={editing}
                isSelected={widget.instanceId === selected?.instanceId}
                onRemove={id => dispatch({ type: "remove", id })}
                onSelect={select}
                widget={widget}
              />
            </React.Fragment>
          ))}

          {incoming !== null && incoming.index >= placed.length
            ? incomingSlot
            : null}

          {editing && (
            <DropPlaceholder
              isEmpty={placed.length === 0 && incoming === null}
            />
          )}
        </div>
      </div>
    </SortableContext>
  );
};

export const DashboardGrid = () => {
  const {
    addWidget,
    available,
    isEditing,
    placed,
    preview,
    selected,
    setIsEditing,
  } = useDashboardBoard();

  const editing = isEditing && preview === "edit";

  return (
    <>
      {placed.length === 0 && !isEditing ? (
        <EmptyBoard onEdit={() => setIsEditing(true)} />
      ) : (
        <Board editing={editing} />
      )}

      <WidgetPanel
        actions={<DashboardPanelActions />}
        layouts={isEditing ? <LayoutTools /> : null}
        isOpen={editing}
        onAdd={addWidget}
        properties={
          selected === null ? null : (
            <WidgetPropertiesPanel
              key={selected.instanceId}
              widget={selected}
            />
          )
        }
        widgets={available}
      />
    </>
  );
};
