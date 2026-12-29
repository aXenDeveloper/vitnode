import { ArrowClockwiseIcon, ChartBarIcon } from "@phosphor-icons/react/ssr";
import {
  keepPreviousData,
  useQuery,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { PageTitle } from "@/components/ui/page-title";
import { CardsPendingSkeleton } from "@/tanstack/pending";
import { ContentTranslationSheet } from "@/views/admin/views/core/ai/content-translation/content-translation-sheet";
import { AiActionGroups } from "@/views/admin/views/core/ai/overview/action-groups";
import {
  AiOverviewContent,
  AiOverviewRangePicker,
} from "@/views/admin/views/core/ai/overview/overview-content";
import { AiSettingsSheet } from "@/views/admin/views/core/ai/settings/settings-sheet";

import type { AdminAiOverviewRouteData } from "./route";
import type { AiOverviewRouteSearch } from "./route-search";

import { RouteMessages } from "../../i18n/route-messages";
import {
  adminAiActionsQuery,
  adminAiModelsQuery,
  adminAiOverviewQuery,
  useAdminAiMutations,
} from "./query";
import { ADMIN_AI_NAMESPACES } from "./route";

export interface AdminAiOverviewRouteProps extends AdminAiOverviewRouteData {
  navigate: (options: {
    resetScroll: boolean;
    search: AiOverviewRouteSearch;
  }) => Promise<void>;
  settingsOpen: boolean;
}

const AiOverviewLoadError = ({
  isRetrying,
  onRetry,
}: {
  isRetrying: boolean;
  onRetry: () => void;
}) => {
  const t = useTranslations("admin.ai.overview.load_error");
  const tErrors = useTranslations("core.global.errors");

  return (
    <div className="p-4 sm:p-6">
      <Empty className="border" role="alert">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <ChartBarIcon aria-hidden="true" weight="duotone" />
          </EmptyMedia>
          <EmptyTitle>{t("title")}</EmptyTitle>
          <EmptyDescription>{t("desc")}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button isLoading={isRetrying} onClick={onRetry} variant="outline">
            <ArrowClockwiseIcon aria-hidden="true" />
            {tErrors("try_again")}
          </Button>
        </EmptyContent>
      </Empty>
    </div>
  );
};

export const AdminAiOverviewRouteContent = ({
  adminUserId,
  description,
  navigate,
  search,
  settingsOpen,
  title,
}: AdminAiOverviewRouteProps) => {
  const { updateSettings } = useAdminAiMutations();
  const overview = useQuery({
    ...adminAiOverviewQuery({ adminUserId, search }),
    placeholderData: keepPreviousData,
  });
  const { data: actionsData } = useSuspenseQuery(
    adminAiActionsQuery({ adminUserId }),
  );
  const { data: modelsData } = useSuspenseQuery(
    adminAiModelsQuery({ adminUserId }),
  );
  const modelNames = React.useMemo(
    () => new Map(modelsData.models.map(model => [model.id, model.name])),
    [modelsData.models],
  );
  const titles = React.useMemo(
    () =>
      new Map(actionsData.actions.map(action => [action.key, action.title])),
    [actionsData.actions],
  );

  const { data } = overview;

  if (!data && overview.isError) {
    return (
      <RouteMessages namespaces={ADMIN_AI_NAMESPACES}>
        <AiOverviewLoadError
          isRetrying={overview.isFetching}
          onRetry={() => void overview.refetch()}
        />
      </RouteMessages>
    );
  }

  if (!data) return <CardsPendingSkeleton />;

  return (
    <RouteMessages namespaces={ADMIN_AI_NAMESPACES}>
      <div className="flex flex-col gap-4 p-4 sm:p-6">
        <PageTitle className="mb-0" desc={description} h1={title}>
          <div className="flex flex-wrap items-center gap-2">
            <AiOverviewRangePicker
              data={data}
              onChange={next => {
                void navigate({ resetScroll: false, search: next });
              }}
            />
            <AiSettingsSheet
              adminUserId={adminUserId}
              onOpenChange={open => {
                void navigate({
                  resetScroll: false,
                  search: open ? { ...search, settings: "open" } : search,
                });
              }}
              onSave={updateSettings}
              open={settingsOpen}
            />
            <ContentTranslationSheet adminUserId={adminUserId} />
          </div>
        </PageTitle>

        <div
          aria-busy={overview.isPlaceholderData}
          className={cn(
            "flex min-w-0 flex-col gap-4 transition-opacity duration-150 ease-out motion-reduce:transition-none",
            overview.isPlaceholderData && "opacity-60",
          )}
        >
          <AiActionGroups
            actions={actionsData.actions}
            data={data}
            describeModel={id => modelNames.get(id) ?? null}
          />
          <AiOverviewContent
            data={data}
            describeAction={key => titles.get(key) ?? null}
            describeModel={id => modelNames.get(id) ?? null}
            onMonthChange={month => {
              void navigate({
                resetScroll: false,
                search: { ...search, month },
              });
            }}
          />
        </div>
      </div>
    </RouteMessages>
  );
};
