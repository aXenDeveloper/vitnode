import type { AdminDashboardWidgetLayoutItem } from "@vitnode/api/database/dashboard";

import type {
  DashboardLayoutItem,
  DashboardWidgetCatalogEntry,
  ResolvedDashboardWidget,
} from "./types";

import { widgetIdOf } from "./instance-id";
import { normalizeLayout } from "./normalize-layout";

export interface DashboardBoard {
  catalog: DashboardWidgetCatalogEntry[];
  content: Record<string, React.ReactNode>;
  layout: DashboardLayoutItem[];
  managedIds: string[];
}

export const boardLayout = (
  saved: AdminDashboardWidgetLayoutItem[],
  widgets: ResolvedDashboardWidget[],
) => {
  const layout = normalizeLayout({ saved, widgets });

  // A settings-only save (for example a first note) does not customize the grid.
  if (
    saved.every(
      item => !item.span && !item.columns && !item.rows && !item.hidden,
    ) &&
    layout.every(item => item.span === 2)
  ) {
    const mins = new Map(widgets.map(widget => [widget.id, widget.minSpan]));
    if (layout.every(item => mins.get(widgetIdOf(item.id)) === 1)) {
      layout.forEach((item, index) => {
        item.columns = index % 2 === 0 && index === layout.length - 1 ? 12 : 6;
      });
    }
  }

  return layout;
};

export const buildDashboardBoard = ({
  saved,
  widgets,
}: {
  /** The layout this admin has stored, or `[]` when they have none. */
  saved: AdminDashboardWidgetLayoutItem[];
  widgets: ResolvedDashboardWidget[];
}): DashboardBoard => {
  const layout = boardLayout(saved, widgets);

  const widgetIds = new Set(widgets.map(({ id }) => id));

  const managedIds = [
    ...new Set([
      ...saved
        .filter(item => widgetIds.has(widgetIdOf(item.id)))
        .map(item => item.id),
      ...layout.map(item => item.id),
    ]),
  ];

  const content: Record<string, React.ReactNode> = {};

  for (const item of layout) {
    const widget = widgets.find(({ id }) => id === widgetIdOf(item.id));
    if (!widget) continue;

    const Widget = widget.component;
    content[item.id] = (
      <Widget settings={item.settings ?? {}} widgetId={item.id} />
    );
  }

  const catalog: DashboardWidgetCatalogEntry[] = widgets.map(widget => {
    return {
      id: widget.id,
      title: widget.title,
      desc: widget.desc,
      icon: widget.icon,
      category: widget.category,
      allowMultiple: widget.allowMultiple,
      minSpan: widget.minSpan,
      defaultSpan: widget.defaultSpan,
      defaultRows: widget.defaultRows,
      flush: widget.flush,

      component: widget.component,
      hasSettings: !!widget.settingsComponent,
    };
  });

  return { catalog, content, layout, managedIds };
};
