import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";

import type { AdminDashboardWidgetLayoutItem } from "@/database/dashboard";
import type { EnvVitNode } from "@/middlewares/global.middleware";

import { core_admin_dashboard } from "@/database/dashboard";
import { DASHBOARD_WIDGETS_MAX } from "@/lib/dashboard-widgets";

const widgetIdRegex = /^[@\w][\w./@-]*:[\w.-]+(#\d{1,3})?$/;

export const zodWidgetId = z
  .string()
  .min(3)
  .max(132)
  .regex(widgetIdRegex, { message: "Invalid widget id" })
  .openapi({ example: "@vitnode/core:notes" });

export const zodDashboardWidgetSettings = z
  .record(z.string(), z.unknown())
  .openapi({ example: { content: "Remember to renew the TLS cert." } });

const zodSize = z.union([z.literal(1), z.literal(2), z.literal(3)]);

const geometry = {
  columns: z
    .union([
      z.literal(3),
      z.literal(4),
      z.literal(6),
      z.literal(8),
      z.literal(9),
      z.literal(12),
    ])
    .optional(),
  locked: z.boolean().optional(),
};
export const zodDashboardWidgetLayoutItem = z.object({
  ...geometry,
  copyFrom: zodWidgetId.optional(),
  id: zodWidgetId,
  rows: zodSize.openapi({ example: 1 }),
  span: zodSize.openapi({ example: 2 }),
});

export const zodStoredDashboardWidget = z.object({
  ...geometry,
  hidden: z.boolean().optional(),
  id: zodWidgetId,
  rows: zodSize.optional(),
  settings: zodDashboardWidgetSettings.optional(),
  span: zodSize.optional(),
});

export const MAX_STORED_WIDGETS = DASHBOARD_WIDGETS_MAX * 2;

export const zodDashboardLayout = z.object({
  managed: z.array(zodWidgetId).max(MAX_STORED_WIDGETS),
  widgets: z.array(zodDashboardWidgetLayoutItem).max(DASHBOARD_WIDGETS_MAX),
});

const MAX_SETTINGS_BYTES = 64 * 1024;
const encoder = new TextEncoder();

/** Counted in UTF-8 bytes, so the cap means the same thing in every script. */
export const isSettingsTooLarge = (settings: unknown): boolean =>
  encoder.encode(JSON.stringify(settings ?? {})).length > MAX_SETTINGS_BYTES;

/** A further copy of a repeatable widget: `notes#2`, not `notes`. */
const isCopy = (id: string): boolean => id.includes("#");

/**
 * The stored layout after a save. A removed widget stays as a hidden entry, so
 * one that is on by default doesn't return. A removed copy is forgotten: no
 * default brings it back, and its entry would count towards
 * {@link MAX_STORED_WIDGETS} forever.
 */
export const mergeLayoutForSave = ({
  incoming,
  managed,
  previous,
}: {
  incoming: z.infer<typeof zodDashboardWidgetLayoutItem>[];
  managed: string[];
  previous: AdminDashboardWidgetLayoutItem[];
}): AdminDashboardWidgetLayoutItem[] => {
  const previousById = new Map(previous.map(widget => [widget.id, widget]));
  const managedIds = new Set(managed);
  const seen = new Set<string>();
  const next: AdminDashboardWidgetLayoutItem[] = [];

  for (const widget of incoming) {
    if (seen.has(widget.id)) continue;
    seen.add(widget.id);

    // Copies may inherit settings only from the same widget on this administrator’s board.
    const source = widget.copyFrom;
    const settings =
      previousById.get(widget.id)?.settings ??
      (source && source.split("#")[0] === widget.id.split("#")[0]
        ? previousById.get(source)?.settings
        : undefined);
    next.push({
      id: widget.id,
      span: widget.span,
      ...(widget.columns ? { columns: widget.columns } : {}),
      ...(widget.locked ? { locked: true } : {}),
      rows: widget.rows,
      ...(settings ? { settings } : {}),
    });
  }

  for (const widget of previous) {
    if (seen.has(widget.id)) continue;

    if (!managedIds.has(widget.id)) next.push(widget);
    else if (!isCopy(widget.id)) next.push({ ...widget, hidden: true });
  }

  for (const id of managed) {
    if (seen.has(id) || previousById.has(id) || isCopy(id)) continue;
    seen.add(id);

    next.push({ id, hidden: true });
  }

  return next;
};

export const mergeWidgetSettings = ({
  previous,
  settings,
  widgetId,
}: {
  previous: AdminDashboardWidgetLayoutItem[];
  settings: Record<string, unknown>;
  widgetId: string;
}): AdminDashboardWidgetLayoutItem[] => {
  const index = previous.findIndex(widget => widget.id === widgetId);
  if (index === -1) return [...previous, { id: widgetId, settings }];

  return previous.map((widget, at) =>
    at === index
      ? { ...widget, settings: { ...widget.settings, ...settings } }
      : widget,
  );
};

export const getDashboardWidgets = async (
  c: Context<EnvVitNode>,
  userId: number,
): Promise<AdminDashboardWidgetLayoutItem[]> => {
  const [row] = await c
    .get("db")
    .select({ widgets: core_admin_dashboard.widgets })
    .from(core_admin_dashboard)
    .where(eq(core_admin_dashboard.userId, userId))
    .limit(1);

  return row?.widgets ?? [];
};

export const mutateDashboardWidgets = async (
  c: Context<EnvVitNode>,
  userId: number,
  mutate: (
    widgets: AdminDashboardWidgetLayoutItem[],
  ) => AdminDashboardWidgetLayoutItem[],
): Promise<void> => {
  await c.get("db").transaction(async tx => {
    await tx
      .insert(core_admin_dashboard)
      .values({ userId })
      .onConflictDoNothing({ target: core_admin_dashboard.userId });

    const [row] = await tx
      .select({ widgets: core_admin_dashboard.widgets })
      .from(core_admin_dashboard)
      .where(eq(core_admin_dashboard.userId, userId))
      .limit(1)
      .for("update");

    await tx
      .update(core_admin_dashboard)
      .set({ widgets: mutate(row?.widgets ?? []), updatedAt: new Date() })
      .where(eq(core_admin_dashboard.userId, userId));
  });
};
