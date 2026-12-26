/** Stable path shared by a plugin's browser navigation and its server report. */
export const analyticsReportPath = (
  pluginId: string,
  report: { id: string; path?: string },
): string =>
  report.path ??
  `p-${pluginId.replace(/^@/, "").replaceAll("/", "--").replaceAll(".", "-")}--${report.id}`;
