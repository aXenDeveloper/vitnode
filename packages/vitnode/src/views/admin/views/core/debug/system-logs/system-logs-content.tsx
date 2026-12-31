import {
  ArrowsClockwiseIcon,
  TableIcon,
  TerminalWindowIcon,
} from "@phosphor-icons/react/ssr";
import { useState } from "react";
import { useTranslations } from "use-intl";

import { DateFormat } from "@/components/date-format";
import { ContentDataTable } from "@/components/table/content";
import { PaginationDataTable } from "@/components/table/pagination";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardFooter,
  CardHeader,
  CardIcon,
  CardPanel,
  CardTitle,
} from "@/components/ui/card";
import { RunLogs } from "@/components/ui/run-logs";
import { SlidingNumber } from "@/components/ui/sliding-number";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

import type { DebugLogRow, DebugLogsPage } from "../debug-query";

import { MoreActionSystemLogs } from "./actions/more/more";
import { BadgeTypeLog } from "./badges/badge-type-log";

/** How much of a log line is shown before it is cut. */
const CONTENT_CHARACTERS = 50;

export const SystemLogsContent = ({
  data,
  automatic,
  onAutomaticChange,
  onRefresh,
  refreshing,
  failed,
}: {
  data: DebugLogsPage;
  automatic: boolean;
  onAutomaticChange: (enabled: boolean) => void;
  onRefresh: () => void;
  refreshing: boolean;
  failed: boolean;
}) => {
  const t = useTranslations("admin.debug.logs");
  const [run, setRun] = useState(false);
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <ToggleGroup
        aria-label={t("view")}
        value={[run ? "run" : "table"]}
        onValueChange={value => {
          if (!value.length) return;
          setRun(value[0] === "run");
          if (value[0] !== "run") onAutomaticChange(false);
        }}
      >
        <ToggleGroupItem value="table">
          <TableIcon aria-hidden weight="duotone" />
          {t("table")}
        </ToggleGroupItem>
        <ToggleGroupItem value="run">
          <TerminalWindowIcon aria-hidden weight="duotone" />
          {t("run")}
        </ToggleGroupItem>
      </ToggleGroup>
      {run ? (
        <>
          <Card variant="secondary">
            <CardHeader>
              <CardIcon>
                <TerminalWindowIcon aria-hidden weight="duotone" />
              </CardIcon>
              <CardTitle render={<h3 />}>{t("run")}</CardTitle>
            </CardHeader>
            <CardPanel>
              <RunLogs
                entries={data.edges.map(row => ({
                  actions: <MoreActionSystemLogs {...row} />,
                  id: row.id,
                  level: row.type,
                  message: row.content,
                  source: row.pluginId,
                  timestamp: <DateFormat date={row.createdAt} showFullDate />,
                }))}
                labels={{
                  clear: t("clear_search"),
                  empty: t("empty"),
                  levels: {
                    debug: t("types.debug"),
                    error: t("types.error"),
                    warn: t("types.warn"),
                  },
                  levelsTitle: t("type"),
                  noMatches: t("no_matches"),
                  search: t("search_page"),
                  shown: count => (
                    <>
                      {t.rich("shown", {
                        count,
                        n: () => <SlidingNumber value={count} />,
                      })}
                    </>
                  ),
                  title: t("run"),
                }}
              />
            </CardPanel>
            <CardFooter className="justify-between">
              <div className="text-foreground flex items-center gap-2 text-sm font-medium">
                <Switch
                  aria-label={t("automatic")}
                  checked={automatic}
                  onCheckedChange={onAutomaticChange}
                  size="sm"
                />
                {t("automatic")}
              </div>
              <Button
                aria-label={t("refresh")}
                isLoading={refreshing}
                onClick={onRefresh}
                size="icon-sm"
                variant="outline"
              >
                <ArrowsClockwiseIcon aria-hidden />
              </Button>
            </CardFooter>
          </Card>
          {failed && (
            <p role="alert" className="text-destructive text-sm">
              {t("failed")}
            </p>
          )}
          <PaginationDataTable pageInfo={data.pageInfo} />
        </>
      ) : (
        <SystemLogsTable data={data} />
      )}
    </div>
  );
};

const SystemLogsTable = ({ data }: { data: DebugLogsPage }) => {
  const t = useTranslations("admin.debug.logs");

  return (
    <ContentDataTable<DebugLogRow>
      columns={[
        {
          accessorKey: "pluginId",
          header: t("plugin"),
          className: "w-48",
        },
        {
          accessorKey: "type",
          header: t("type"),
          cell: ({ row }) => <BadgeTypeLog type={row.type} />,
        },
        {
          accessorKey: "createdAt",
          header: t("created_at"),
          cell: ({ row }) => <DateFormat date={row.createdAt} />,
        },
        {
          accessorKey: "content",
          header: t("content"),
          cell: ({ row }) => {
            const content = row.content;
            const isLong = content.length > CONTENT_CHARACTERS;

            return (
              <span>
                {isLong ? `${content.slice(0, CONTENT_CHARACTERS)}…` : content}
              </span>
            );
          },
        },
        {
          id: "actions",
          header: "",
          align: "right",
          cell: ({ row }) => <MoreActionSystemLogs {...row} />,
        },
      ]}
      edges={data.edges}
      id="system-logs-table"
      order={{
        columns: ["createdAt", "pluginId", "type"],
        defaultOrder: {
          column: "createdAt",
          order: "desc",
        },
      }}
      pageInfo={data.pageInfo}
    />
  );
};
