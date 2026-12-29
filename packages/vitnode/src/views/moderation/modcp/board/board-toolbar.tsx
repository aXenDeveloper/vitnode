import { ColumnsIcon, FunnelIcon, RowsIcon } from "@phosphor-icons/react/ssr";
import { useTranslations } from "use-intl";

import { FiltersDataTable } from "@/components/table/filters";
import { SearchDataTable } from "@/components/table/search";
import { SlidingNumber } from "@/components/ui/sliding-number";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

import type { ModcpBoardStatus } from "../modcp-query";

import { MODCP_BOARD_STATUSES } from "../modcp-query";

const SCOPES = ["all", ...MODCP_BOARD_STATUSES] as const;

export type BoardScope = (typeof SCOPES)[number];

export const BoardToolbar = ({
  counts,
  list,
  onListChange,
  onScopeChange,
  scope,
}: {
  counts: Record<ModcpBoardStatus, number>;
  list: boolean;
  onListChange: (list: boolean) => void;
  onScopeChange: (scope: BoardScope) => void;
  scope: BoardScope;
}) => {
  const t = useTranslations("core.moderation.modcp.reports");
  const statusLabel = useTranslations("core.moderation.statuses");
  const total = counts.new + counts.in_progress + counts.done;

  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
      <Tabs
        className="max-w-full overflow-x-auto overscroll-x-contain @max-md/board:w-full"
        onValueChange={value => {
          const next = SCOPES.find(status => status === value);
          if (next) onScopeChange(next);
        }}
        value={scope}
      >
        <TabsList
          aria-label={t("board.status")}
          className="min-w-max bg-transparent @max-md/board:w-full"
        >
          {SCOPES.map(status => (
            <TabsTrigger
              className="gap-1.5 px-2.5 @max-sm/board:gap-1 @max-sm/board:px-1.5"
              key={status}
              value={status}
            >
              {status === "all" ? t("board.all") : statusLabel(status)}
              <SlidingNumber
                className="text-muted-foreground text-xs @max-xs/board:sr-only"
                value={status === "all" ? total : counts[status]}
              />
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      <div
        className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-2 @max-3xl/board:basis-full"
        data-dock-part="tools"
      >
        <div className="min-w-0 flex-1 basis-36 @3xl/board:max-w-56">
          <SearchDataTable searchPlaceholder={t("search_placeholder")} />
        </div>
        <FiltersDataTable
          filters={[
            {
              id: "assigned",
              label: t("filters.assigned"),
              options: [
                { label: t("filters.me"), value: "me" },
                { label: t("filters.unassigned"), value: "unassigned" },
              ],
              single: { allLabel: t("filters.any") },
              triggerClassName: "h-9 pointer-coarse:after:-inset-y-1.25",
              triggerIcon: <FunnelIcon aria-hidden weight="duotone" />,
            },
          ]}
        />
        <ToggleGroup
          aria-label={t("board.view")}
          className="hidden shrink-0 @min-[34rem]/board:flex"
          onValueChange={values => {
            if (values[0]) onListChange(values[0] === "list");
          }}
          value={[list ? "list" : "board"]}
        >
          <ToggleGroupItem
            aria-label={t("board.columns")}
            className="px-2"
            title={t("board.columns")}
            value="board"
          >
            <ColumnsIcon aria-hidden weight="duotone" />
          </ToggleGroupItem>
          <ToggleGroupItem
            aria-label={t("board.list")}
            className="px-2"
            title={t("board.list")}
            value="list"
          >
            <RowsIcon aria-hidden weight="duotone" />
          </ToggleGroupItem>
        </ToggleGroup>
      </div>
    </div>
  );
};
