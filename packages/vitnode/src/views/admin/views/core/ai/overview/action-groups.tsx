import {
  ChartBarIcon,
  TreeStructureIcon,
  WarningCircleIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { AiActionIcon } from "@/components/ai/action-icon";
import { RevealPanel } from "@/components/reveal-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardIcon,
  CardTitle,
} from "@/components/ui/card";
import { EmptyMessage } from "@/components/ui/empty";

import type { AdminAiAction, AdminAiOverview } from "../ai-query";

import { type ActionEntry, useActionEntries } from "./action-group-entries";
import { ActionGroupHub } from "./action-group-hub";
import { ActionGroupSection } from "./action-group-section";
import { ActionGroupStats } from "./action-group-stats";
import { useOverviewFormat } from "./overview-format";

const GroupsHeader = ({ range }: Pick<AdminAiOverview, "range">) => {
  const t = useTranslations("admin.ai.overview.groups");
  const fmt = useOverviewFormat();
  const { failures } = range.totals;

  return (
    <CardHeader>
      <CardIcon>
        <TreeStructureIcon aria-hidden weight="duotone" />
      </CardIcon>
      <CardTitle
        className="flex flex-wrap items-center justify-between gap-2 py-1"
        render={<h2 />}
      >
        {t("title")}
        <span className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs font-normal tabular-nums">
          {fmt.range(range.start, range.end)}
          {failures ? (
            <Badge variant="warning">
              <WarningCircleIcon aria-hidden weight="duotone" />
              {t("failed", { count: failures })}
            </Badge>
          ) : null}
        </span>
      </CardTitle>
    </CardHeader>
  );
};

/** The pinned action's stats below the groups, on wide screens. */
const SelectedAction = ({
  entry,
  onClose,
}: {
  entry: ActionEntry;
  onClose: () => void;
}) => {
  const t = useTranslations("core.global");

  return (
    <div className="pt-4">
      <div className="bg-card text-card-foreground ring-border flex flex-col gap-4 rounded-lg p-4 ring-1">
        <div className="flex items-center gap-2">
          <AiActionIcon
            icon={entry.action?.icon ?? null}
            enabled={!!entry.action?.settings.enabled}
          />
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold text-pretty">{entry.name}</h3>
            <p className="text-muted-foreground text-xs wrap-anywhere">
              {entry.action ? entry.plugin + " · " + entry.model : entry.id}
            </p>
          </div>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={t("close")}
            onClick={onClose}
          >
            <XIcon aria-hidden />
          </Button>
        </div>
        <ActionGroupStats totals={entry.totals} />
      </div>
    </div>
  );
};

/** Every AI action as a tree by plugin. Hover lights its path, a click pins its stats. */
export const AiActionGroups = ({
  actions,
  data,
  describeModel,
}: {
  actions: readonly AdminAiAction[];
  data: AdminAiOverview;
  describeModel: (id: string) => string | null;
}) => {
  const t = useTranslations("admin.ai");
  const id = React.useId();
  const [pinned, pin] = React.useState<string | null>(null);
  const [hovered, hover] = React.useState<string | null>(null);
  const origin = React.useRef<HTMLButtonElement | null>(null);
  const entries = useActionEntries({
    actions,
    byAction: data.byAction,
    describeModel,
  });
  const selected = entries.find(entry => entry.id === pinned);
  const active = selected ?? entries.find(entry => entry.id === hovered);
  const groups = Array.from(
    Map.groupBy(entries, entry => entry.plugin),
  ).toSorted((a, b) => b[1].length - a[1].length);
  const split = groups.length <= 3 && (groups[0]?.[1].length ?? 0) > 2;

  const close = () => {
    pin(null);
    hover(null);
  };
  const toggle = (entryId: string, button: HTMLButtonElement) => {
    origin.current = button;
    if (entryId === pinned) close();
    else pin(entryId);
  };

  return (
    <Card className="@container/ai">
      <GroupsHeader range={data.range} />
      <CardContent className="bg-background text-foreground dark:bg-background min-w-0 p-3 @2xl/ai:p-5">
        {entries.length === 0 ? (
          <EmptyMessage
            illustration="chart"
            icon={<ChartBarIcon aria-hidden weight="duotone" />}
          >
            {t("overview.groups.empty")}
          </EmptyMessage>
        ) : (
          <div className="mx-auto max-w-5xl">
            <div
              className={cn(
                groups.length <= 3 && "@3xl/ai:mx-auto @3xl/ai:w-64",
              )}
            >
              <ActionGroupHub
                root
                name={t("actions.title")}
                actions={entries.length}
                runs={data.range.totals.operations}
              />
            </div>
            <div
              className={cn(
                "grid grid-cols-1",
                groups.length === 1 &&
                  "@3xl/ai:mx-auto @3xl/ai:w-full @3xl/ai:max-w-lg",
                groups.length === 2 && "@3xl/ai:grid-cols-2",
                groups.length === 3 && [
                  "@3xl/ai:grid-cols-3",
                  split && "@5xl/ai:grid-cols-[1fr_2fr_1fr]",
                ],
              )}
            >
              {groups.map(([plugin, items], index) => (
                <ActionGroupSection
                  key={plugin}
                  active={active}
                  entries={items}
                  groupCount={groups.length}
                  index={index}
                  onHover={hover}
                  onToggle={toggle}
                  panelIdPrefix={id}
                  plugin={plugin}
                  selected={selected}
                  split={split}
                />
              ))}
            </div>
            <RevealPanel
              id={id}
              open={!!selected}
              className="hidden @3xl/ai:block"
            >
              {selected ? (
                <SelectedAction
                  entry={selected}
                  onClose={() => {
                    origin.current?.focus();
                    close();
                  }}
                />
              ) : null}
            </RevealPanel>
          </div>
        )}
      </CardContent>
    </Card>
  );
};
