import type { DraggableAttributes } from "@dnd-kit/core";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowsLeftRightIcon,
  CopyIcon,
  LockIcon,
  LockOpenIcon,
  SlidersHorizontalIcon,
  TrashIcon,
} from "@phosphor-icons/react/ssr";
import { DASHBOARD_WIDGETS_MAX } from "@vitnode/api/lib/dashboard-widgets";
import { cn } from "cn";
import { useReducedMotion } from "motion/react";
import React from "react";
import { useTranslations } from "use-intl";

import { ActionSwapIcon } from "@/components/ui/action-swap";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardDescription,
  CardHeader,
  CardIcon,
  CardPanel,
  CardTitle,
} from "@/components/ui/card";
import { DRAG_SHIFT_TRANSITION } from "@/lib/dnd/drag-motion";
import { IconAction } from "@/views/admin/views/core/shared/icon-action";

import type { DashboardWidgetView } from "../widgets/types";

import { useDashboardBoard } from "./board-context";
import { widthOf, pairFor } from "./geometry";
import { ResizeHandle } from "./resize-handle";
import { rowsClasses, spanClasses } from "./span-classes";
import { WidgetContentSkeleton } from "./widget-skeleton";

const ARRIVAL_CLASS =
  "animate-in fade-in zoom-in-98 duration-250 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:animate-none";

export const WidgetFrameContent = ({
  action,
  isEditing,
  widget,
}: {
  action?: React.ReactNode;
  isEditing?: boolean;
  widget: DashboardWidgetView;
}) => {
  const content = (
    <React.Suspense
      fallback={
        <div className={cn(widget.flush && "p-4")}>
          <WidgetContentSkeleton rows={widget.rows} />
        </div>
      }
    >
      {widget.content}
    </React.Suspense>
  );

  return (
    <>
      <CardHeader>
        {!!widget.icon && <CardIcon aria-hidden>{widget.icon}</CardIcon>}
        <CardTitle
          className="min-w-0 text-pretty wrap-anywhere"
          render={<h2 />}
        >
          {widget.title}
        </CardTitle>
        {!!widget.desc && (
          <CardDescription className="@max-xs/widget:hidden">
            {widget.desc}
          </CardDescription>
        )}
        {action}
      </CardHeader>

      <CardPanel>
        <div
          className={cn(
            "flex min-w-0 flex-1 flex-col",
            !widget.flush && "p-(--card-spacing)",
          )}
        >
          {isEditing ? (
            <div
              className="pointer-events-none flex flex-1 flex-col opacity-60"
              inert
              key={widget.contentKey}
            >
              {content}
            </div>
          ) : (
            <React.Fragment key={widget.contentKey}>{content}</React.Fragment>
          )}
        </div>
      </CardPanel>
    </>
  );
};

const WidgetEditTools = ({
  onRemove,
  onSelect,
  widget,
}: {
  onRemove: () => void;
  onSelect: () => void;
  widget: DashboardWidgetView;
}) => {
  const t = useTranslations("admin.dashboard.widgets");

  return (
    <CardAction
      className="relative z-10 gap-0.5 @max-xs/widget:hidden"
      onKeyDown={event => event.stopPropagation()}
      onPointerDown={event => event.stopPropagation()}
    >
      <Button
        aria-label={t("settings.open", { title: widget.title })}
        onClick={onSelect}
        size="icon-sm"
        variant="ghost"
      >
        <SlidersHorizontalIcon aria-hidden weight="duotone" />
      </Button>
      <Button
        disabled={widget.locked}
        aria-label={t("remove", { title: widget.title })}
        className="hover:bg-destructive/10 hover:text-destructive"
        onClick={onRemove}
        size="icon-sm"
        variant="ghost"
      >
        <TrashIcon aria-hidden weight="duotone" />
      </Button>
    </CardAction>
  );
};

export const WidgetTools = ({ widget }: { widget: DashboardWidgetView }) => {
  const { placed, dispatch, duplicate } = useDashboardBoard();
  const t = useTranslations("admin.dashboard.widgets.layout");
  const id = widget.instanceId;
  const index = placed.indexOf(widget);
  const other = placed[index + 1] ?? placed[index - 1];
  return (
    <div
      className="flex items-center gap-1"
      onKeyDown={event => event.stopPropagation()}
      onPointerDown={event => event.stopPropagation()}
    >
      <IconAction
        size="icon-sm"
        tooltip={widget.locked ? t("unlock") : t("lock")}
        onClick={() => dispatch({ type: "lock", id })}
      >
        <ActionSwapIcon value={widget.locked ? "locked" : "unlocked"}>
          {widget.locked ? (
            <LockIcon aria-hidden weight="duotone" />
          ) : (
            <LockOpenIcon aria-hidden weight="duotone" />
          )}
        </ActionSwapIcon>
      </IconAction>
      {other && (
        <IconAction
          size="icon-sm"
          disabled={!!widget.locked || !!other.locked}
          tooltip={t("swap", { title: other.title })}
          onClick={() =>
            dispatch({ type: "swap", id, other: other.instanceId })
          }
        >
          <ArrowsLeftRightIcon aria-hidden />
        </IconAction>
      )}
      {widget.allowMultiple && (
        <IconAction
          size="icon-sm"
          disabled={!!widget.locked || placed.length >= DASHBOARD_WIDGETS_MAX}
          tooltip={t("duplicate")}
          onClick={() => duplicate(id)}
        >
          <CopyIcon aria-hidden weight="duotone" />
        </IconAction>
      )}
    </div>
  );
};

/** The card's columns; a ¼ beside a ¾ stays in one row on a narrower board too. */
const columnClassesOf = (
  widget: DashboardWidgetView,
  placed: DashboardWidgetView[],
) => {
  const at = placed.indexOf(widget);
  const width = widthOf(widget);
  if (
    (width === 3 || width === 9) &&
    (pairFor(placed, at) ?? pairFor(placed, at - 1))
  ) {
    return width === 3
      ? "@2xl/board:col-span-4 @5xl/board:col-span-3"
      : "@2xl/board:col-span-8 @5xl/board:col-span-9";
  }

  return spanClasses[width];
};

const editClassesOf = ({
  isDragging,
  isLocked,
  isResizing,
  isSelected,
}: {
  isDragging: boolean;
  isLocked: boolean;
  isResizing: boolean;
  isSelected: boolean;
}) => {
  if (isDragging) return undefined;

  return cn(
    !isResizing && !isLocked && "cursor-grab active:cursor-grabbing",
    !isResizing && !isSelected && "hover:ring-primary/50",
    isSelected && "ring-primary ring-2",
  );
};

/** Covers the card while editing: a click selects it, a drag moves it. */
const SelectWidgetButton = ({
  activatorRef,
  attributes,
  isSelected,
  onSelect,
  widget,
}: {
  activatorRef: (element: HTMLElement | null) => void;
  attributes: DraggableAttributes;
  isSelected: boolean;
  onSelect: (id: string) => void;
  widget: DashboardWidgetView;
}) => {
  const t = useTranslations("admin.dashboard.widgets");

  return (
    <button
      {...(widget.locked ? {} : attributes)}
      aria-current={isSelected}
      aria-label={t("select", { title: widget.title })}
      className={cn(
        "focus-visible:ring-ring absolute inset-0 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-inset",
        widget.locked ? "cursor-pointer" : "cursor-grab active:cursor-grabbing",
      )}
      onClick={() => {
        onSelect(widget.instanceId);
      }}
      ref={activatorRef}
      type="button"
    />
  );
};

/** The tools floating above the card, hidden while it moves, and its resize handle. */
const WidgetLayoutControls = ({
  isMoving,
  isSelected,
  onResizingChange,
  widget,
}: {
  isMoving: boolean;
  isSelected: boolean;
  onResizingChange: (isResizing: boolean) => void;
  widget: DashboardWidgetView;
}) => (
  <>
    {(isSelected || widget.locked) && !isMoving && (
      <div className="bg-popover text-popover-foreground ring-border absolute start-1/2 -top-8 z-10 -translate-x-1/2 rounded-lg p-0.5 shadow-lg ring-1 max-lg:hidden rtl:translate-x-1/2">
        <WidgetTools widget={widget} />
      </div>
    )}
    {!widget.locked && (
      <ResizeHandle onResizingChange={onResizingChange} widget={widget} />
    )}
  </>
);

export const WidgetCard = ({
  isArriving,
  isEditing,
  isSelected,
  onRemove,
  onSelect,
  widget,
}: {
  isArriving: boolean;
  isEditing: boolean;
  isSelected: boolean;
  onRemove: (id: string) => void;
  onSelect: (id: string) => void;
  widget: DashboardWidgetView;
}) => {
  const { placed } = useDashboardBoard();
  const reduceMotion = useReducedMotion();
  const [resizing, setResizing] = React.useState(false);
  const {
    attributes,
    isDragging,
    listeners,
    setActivatorNodeRef,
    setNodeRef,
    transform,
    transition,
  } = useSortable({
    disabled: !isEditing || !!widget.locked,
    id: widget.instanceId,
    transition: reduceMotion ? null : DRAG_SHIFT_TRANSITION,
  });

  return (
    <Card
      className={cn(
        "group/widget relative transition-[box-shadow,background-color,outline-color] duration-150 ease-out motion-reduce:transition-none",
        columnClassesOf(widget, placed),
        "@container/widget",
        rowsClasses[widget.rows],
        isEditing &&
          editClassesOf({
            isDragging,
            isLocked: !!widget.locked,
            isResizing: resizing,
            isSelected,
          }),
        resizing && "ring-primary z-20 ring-2",
        isDragging &&
          "bg-primary/5 outline-primary/50 ring-0 outline-2 -outline-offset-2 outline-dashed *:opacity-0",
        isArriving && ARRIVAL_CLASS,
      )}
      data-dashboard-widget={widget.instanceId}
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      {...(isEditing ? listeners : {})}
    >
      {isEditing && (
        <SelectWidgetButton
          activatorRef={setActivatorNodeRef}
          attributes={attributes}
          isSelected={isSelected}
          onSelect={onSelect}
          widget={widget}
        />
      )}

      <WidgetFrameContent
        action={
          isEditing ? (
            <WidgetEditTools
              onRemove={() => onRemove(widget.instanceId)}
              onSelect={() => onSelect(widget.instanceId)}
              widget={widget}
            />
          ) : null
        }
        isEditing={isEditing}
        widget={widget}
      />

      {isEditing && (
        <WidgetLayoutControls
          isMoving={isDragging || resizing}
          isSelected={isSelected}
          onResizingChange={setResizing}
          widget={widget}
        />
      )}
    </Card>
  );
};
