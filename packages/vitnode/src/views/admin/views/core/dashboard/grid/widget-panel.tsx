import { useDraggable } from "@dnd-kit/core";
import { SquaresFourIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { Card, CardHeader, CardTitle, CardPanel } from "@/components/ui/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
} from "@/components/ui/sidebar";
import {
  WidgetOptionBody,
  WIDGET_OPTION_CLASS,
  WidgetPickerSearch,
} from "@/components/widget-picker";

import type { DashboardWidgetOption } from "../widgets/types";

import { groupWidgets } from "./group-widgets";
import { panelDraggableId } from "./panel-drag-id";

export const WidgetOptionCardBody = ({
  widget,
}: {
  widget: DashboardWidgetOption;
}) => (
  <WidgetOptionBody
    entry={{ name: widget.title, description: widget.desc }}
    icon={widget.icon ?? <SquaresFourIcon aria-hidden weight="duotone" />}
  />
);

const PanelItem = ({
  onAdd,
  widget,
}: {
  onAdd: (widget: DashboardWidgetOption) => void;
  widget: DashboardWidgetOption;
}) => {
  const t = useTranslations("admin.dashboard.widgets");
  const { attributes, isDragging, listeners, setNodeRef } = useDraggable({
    id: panelDraggableId(widget.id),
    data: { fromPanel: true, widget },
  });
  const { onKeyDown: _keyboardActivator, ...pointerListeners } =
    listeners ?? {};

  return (
    <li>
      <button
        {...attributes}
        {...pointerListeners}
        aria-label={t("panel.add", { title: widget.title })}
        className={cn(
          WIDGET_OPTION_CLASS,
          "group/entry focus-visible:outline-ring enabled:hover:bg-muted enabled:hover:text-foreground enabled:active:bg-foreground/10 ease-fluid cursor-grab transition-[background-color,opacity] duration-150 select-none focus-visible:outline-2 focus-visible:-outline-offset-2 active:cursor-grabbing motion-reduce:transition-none",
          isDragging && "opacity-50",
        )}
        onClick={() => {
          onAdd(widget);
        }}
        ref={setNodeRef}
        type="button"
      >
        <WidgetOptionCardBody widget={widget} />
      </button>
    </li>
  );
};

const PANEL_MOTION_CLASS =
  "animate-in fade-in duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:animate-none";

export const WidgetPanel = ({
  layouts,
  actions,
  isOpen,
  onAdd,
  properties,
  widgets,
}: {
  layouts?: React.ReactNode;
  actions?: React.ReactNode;
  isOpen: boolean;
  onAdd: (widget: DashboardWidgetOption) => void;
  properties?: React.ReactNode;
  widgets: DashboardWidgetOption[];
}) => {
  const t = useTranslations("admin.dashboard.widgets");
  const global = useTranslations("core.global");
  const [query, setQuery] = React.useState("");

  const [wasOpen, setWasOpen] = React.useState(isOpen);
  if (wasOpen !== isOpen) {
    setWasOpen(isOpen);
    if (!isOpen) setQuery("");
  }

  const groups = groupWidgets({ query, widgets });

  return (
    <div
      aria-hidden={!isOpen}
      className={cn(
        "flex w-full max-lg:fixed max-lg:inset-x-0 max-lg:bottom-(--mobile-nav-offset,0) max-lg:z-30 max-lg:h-[48dvh] max-lg:pb-[env(safe-area-inset-bottom)] max-lg:shadow-lg",
        !isOpen && "hidden",
        "motion-reduce:transition-none lg:fixed lg:inset-e-2 lg:top-2 lg:bottom-2 lg:z-10 lg:mt-0 lg:flex lg:w-(--admin-aside-width) lg:transition-transform lg:duration-200 lg:ease-[cubic-bezier(0.32,0.72,0,1)]",
        !isOpen &&
          "lg:translate-x-[calc(100%+0.5rem)] lg:rtl:-translate-x-[calc(100%+0.5rem)]",
      )}
      data-admin-aside={isOpen ? "open" : "closed"}
      inert={!isOpen}
    >
      <Sidebar
        className="bg-background text-foreground h-auto w-full overflow-hidden rounded-xl border lg:h-full lg:border-0 lg:shadow-sm"
        collapsible="none"
      >
        <React.Activity mode={properties ? "hidden" : "visible"}>
          <div
            className={cn(
              "flex min-h-0 flex-1 flex-col",
              PANEL_MOTION_CLASS,
              "slide-in-from-left-4 rtl:slide-in-from-right-4",
            )}
          >
            <SidebarHeader className="gap-3 px-3 py-2 lg:pt-4 lg:pb-3 max-lg:[&_p]:hidden [@media(max-height:640px)]:max-lg:hidden">
              <div className="flex items-start gap-2.5">
                <span className="bg-primary/10 text-primary grid size-9 shrink-0 place-items-center rounded-md">
                  <SquaresFourIcon
                    aria-hidden
                    className="size-5"
                    weight="duotone"
                  />
                </span>
                <div className="flex flex-col gap-0.5">
                  <h2 className="text-base leading-6 font-semibold">
                    {t("panel.title")}
                  </h2>
                  <p className="text-muted-foreground text-xs leading-relaxed text-pretty">
                    {t("panel.desc")}
                  </p>
                </div>
              </div>

              {widgets.length > 0 && (
                <WidgetPickerSearch
                  label={t("panel.search")}
                  clearLabel={global("clear")}
                  query={query}
                  setQuery={setQuery}
                />
              )}
            </SidebarHeader>

            <SidebarContent className="gap-3 overflow-y-auto overscroll-contain px-3 pb-3">
              {!query.trim() && layouts}
              {widgets.length === 0 ? (
                <Empty size="sm" className="p-6">
                  <EmptyHeader>
                    <EmptyMedia variant="icon" illustration="dashboard">
                      <SquaresFourIcon aria-hidden weight="duotone" />
                    </EmptyMedia>
                    <EmptyTitle className="text-sm">
                      {t("panel.empty_title")}
                    </EmptyTitle>
                    <EmptyDescription className="text-xs">
                      {t("panel.empty_desc")}
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : groups.length === 0 ? (
                <Empty size="sm" className="p-6">
                  <EmptyHeader>
                    <EmptyMedia variant="icon" illustration="search">
                      <SquaresFourIcon aria-hidden weight="duotone" />
                    </EmptyMedia>
                    <EmptyTitle className="text-sm">
                      {t("panel.no_results_title")}
                    </EmptyTitle>
                    <EmptyDescription className="text-xs">
                      {t("panel.no_results_desc", { query: query.trim() })}
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : (
                groups.map(group => (
                  <Card key={group.id} render={<section />} size="sm">
                    <CardHeader>
                      <CardTitle render={<h3 />}>{group.title}</CardTitle>
                    </CardHeader>
                    <CardPanel render={<ul />}>
                      {group.widgets.map(widget => (
                        <PanelItem
                          key={widget.id}
                          onAdd={onAdd}
                          widget={widget}
                        />
                      ))}
                    </CardPanel>
                  </Card>
                ))
              )}
            </SidebarContent>
          </div>
        </React.Activity>

        {properties ? (
          <div
            className={cn(
              "min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain",
              PANEL_MOTION_CLASS,
              "slide-in-from-right-4 rtl:slide-in-from-left-4",
            )}
          >
            {properties}
          </div>
        ) : null}

        {!!actions && (
          <SidebarFooter className="bg-card text-card-foreground border-sidebar-border border-t p-2 lg:p-3 max-lg:[&_[role=status]]:sr-only">
            {actions}
          </SidebarFooter>
        )}
      </Sidebar>
    </div>
  );
};
