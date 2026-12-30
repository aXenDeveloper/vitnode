import React from "react";
import { useTranslations } from "use-intl";

import {
  MostErrored,
  type MostErroredSource,
} from "@/components/ui/most-errored";

import type { DebugLogRow } from "../debug-query";

// Entries can hold a whole stack trace. The card needs the first line.
const firstLine = (content: string) =>
  content.slice(0, 300).trimStart().split("\n", 1)[0]?.trim() ?? "";

const mostCommon = (messages: string[]) => {
  const counts = new Map<string, number>();
  for (const message of messages) {
    counts.set(message, (counts.get(message) ?? 0) + 1);
  }

  return [...counts].toSorted((a, b) => b[1] - a[1])[0]?.[0];
};

const errorsByPlugin = (logs: readonly DebugLogRow[]): MostErroredSource[] => {
  const plugins = new Map<string, { errors: DebugLogRow[]; total: number }>();
  for (const log of logs) {
    const plugin = plugins.get(log.pluginId) ?? { errors: [], total: 0 };
    plugin.total++;
    if (log.type === "error") plugin.errors.push(log);
    plugins.set(log.pluginId, plugin);
  }

  return [...plugins]
    .filter(([, { errors }]) => errors.length > 0)
    .map(([pluginId, { errors, total }]) => ({
      error: mostCommon(errors.map(({ content }) => firstLine(content))),
      failed: errors.length,
      failures: errors
        .toSorted(
          (a, b) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
        )
        .slice(0, 3)
        .map(({ content, createdAt, id }) => ({
          at: createdAt,
          id,
          message: firstLine(content),
        })),
      id: pluginId,
      name: pluginId,
      total,
    }));
};

/** The plugins behind the errors on one page of the system log. */
export const MostErroredPlugins = ({
  logs,
}: {
  logs: readonly DebugLogRow[];
}) => {
  const t = useTranslations("admin.debug.logs.most_errored");
  const sources = React.useMemo(() => errorsByPlugin(logs), [logs]);
  const failed = sources.reduce((sum, source) => sum + source.failed, 0);

  return (
    <MostErrored
      labels={{
        failed: t("failed", { count: failed }),
        note:
          sources.length > 1
            ? (name, every) => t("note", { every, name })
            : undefined,
        of: total => t("of", { total }),
        total: total => t("total", { total }),
      }}
      period={t("period")}
      sources={sources}
      title={t("title")}
    />
  );
};
