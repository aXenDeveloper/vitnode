/** Plugin width hint in thirds. Saved layouts can specify a finer width on the 12-track board. */
export type AdminDashboardWidgetSpan = 1 | 2 | 3;
/** Minimum height preset for an AdminCP widget, from short to tall. */
export type AdminDashboardWidgetRows = 1 | 2 | 3;
/** The most widgets one admin's dashboard holds. */
export const DASHBOARD_WIDGETS_MAX = 64;
/** A dashboard widget instance's own settings, saved with the admin's layout. */
export type AdminDashboardWidgetSettings = Record<string, unknown>;
