import React from "react";
import { useTranslations } from "use-intl";

import type { DashboardActions } from "../widgets/dashboard-actions";
import type {
  DashboardWidgetCatalogEntry,
  DashboardWidgetOption,
  DashboardWidgetView,
} from "../widgets/types";
import type { DashboardLayoutState } from "./layout-reducer";

import { widgetIdOf } from "../widgets/instance-id";

const RefreshedWidgetContent = ({
  content,
}: {
  content: Promise<React.ReactNode>;
}): React.ReactNode => React.use(content);

type RefreshedWidgets = Record<
  string,
  { content: Promise<React.ReactNode>; revision: number }
>;

/** The widgets read again on request, until `layout` is loaded anew. */
export const useRefreshedWidgets = (
  actions: DashboardActions,
  layout: DashboardLayoutState,
) => {
  const t = useTranslations("admin.dashboard.widgets");
  const [refreshed, setRefreshed] = React.useState<RefreshedWidgets>({});
  const [refreshedLayout, setRefreshedLayout] = React.useState(layout);
  if (refreshedLayout !== layout) {
    setRefreshedLayout(layout);
    setRefreshed({});
  }

  const refreshWidget = React.useCallback(
    (instanceId: string) => {
      const content = actions
        .loadWidgetContent(instanceId)
        .catch((error: unknown) => {
          // oxlint-disable-next-line no-console
          console.error("[dashboard] a widget could not be refreshed", error);

          return (
            <p className="text-destructive text-sm" role="alert">
              {t("refresh_error")}
            </p>
          );
        });

      setRefreshed(current => ({
        ...current,
        [instanceId]: {
          content,
          revision: (current[instanceId]?.revision ?? 0) + 1,
        },
      }));
    },
    [actions, t],
  );

  return { refreshed, refreshWidget };
};

/** The widgets on the board, and the ones that can still be added. */
export const useBoardWidgets = ({
  catalog,
  content,
  items,
  refreshed,
}: {
  catalog: DashboardWidgetCatalogEntry[];
  content: Record<string, React.ReactNode>;
  items: DashboardLayoutState;
  refreshed: RefreshedWidgets;
}) => {
  const catalogById = React.useMemo(
    () => new Map(catalog.map(widget => [widget.id, widget])),
    [catalog],
  );

  const placed = React.useMemo(
    () =>
      items.flatMap<DashboardWidgetView>(item => {
        const widget = catalogById.get(widgetIdOf(item.id));
        if (!widget) return [];

        const refresh = refreshed[item.id];

        return [
          {
            ...widget,
            instanceId: item.id,
            columns: item.columns,
            locked: !!item.locked,
            span: item.span,
            rows: item.rows,
            contentKey: refresh
              ? `refresh:${refresh.revision}`
              : JSON.stringify(item.settings ?? {}),

            content: refresh ? (
              <RefreshedWidgetContent content={refresh.content} />
            ) : (
              (content[item.id] ?? (
                <widget.component
                  settings={item.settings ?? {}}
                  widgetId={item.id}
                />
              ))
            ),
          },
        ];
      }),
    [items, catalogById, content, refreshed],
  );

  const available = React.useMemo<DashboardWidgetOption[]>(() => {
    const used = new Set(items.map(item => widgetIdOf(item.id)));

    return catalog
      .filter(widget => !!widget.allowMultiple || !used.has(widget.id))
      .map(widget => ({
        id: widget.id,
        title: widget.title,
        desc: widget.desc,
        icon: widget.icon,
        category: widget.category,
        allowMultiple: widget.allowMultiple,
        minSpan: widget.minSpan,
        defaultSpan: widget.defaultSpan,
        defaultRows: widget.defaultRows,
      }));
  }, [catalog, items]);

  return { available, catalogById, placed };
};
