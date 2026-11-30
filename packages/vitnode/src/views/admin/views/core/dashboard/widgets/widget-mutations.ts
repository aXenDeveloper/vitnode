import { manifest } from "@vitnode/api/manifest";

import { fetcherClient } from "@/lib/fetcher-client";

import type { DashboardMutationResult } from "./dashboard-actions";

/** One widget's settings, saved. */
export const saveWidgetSettingsInBrowser = async ({
  settings,
  widgetId,
}: {
  settings: Record<string, unknown>;
  widgetId: string;
}): Promise<DashboardMutationResult> => {
  try {
    const response = await fetcherClient({
      plugin: manifest.id,
      args: { body: { settings, widgetId } },
      method: "put",
      module: "admin/dashboard",
      options: { credentials: "include" },
      path: "/widget-settings",
    });

    if (!response.ok) return { error: await response.text() };

    return undefined;
  } catch {
    // `rawApiFetch` throws on a 500 with the server's own error text, already
    // logged where a log belongs. The caller needs an outcome, not a stack.
    return { error: "Failed to save the widget settings." };
  }
};
