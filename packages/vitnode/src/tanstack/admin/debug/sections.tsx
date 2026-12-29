import { ArrowClockwiseIcon, PowerIcon } from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "use-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardPanel,
  CardAction,
} from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { ToolCatalog } from "@/components/ui/tool-catalog";
import { adminQueryRoot } from "@/views/admin/table/query";
import { debugHealth } from "@/views/admin/views/core/debug/health/health";
import { DebugOverview } from "@/views/admin/views/core/debug/sections/overview";
import { SiteStatusFrame } from "@/views/admin/views/core/debug/sections/site-status";
import {
  CacheSection,
  PluginsSection,
  ServicesSection,
  VitnodeSection,
} from "@/views/admin/views/core/debug/sections/systems";

import type { DebugSystemTab } from "./tabs";

import { useAdminIdentity } from "../identity";
import {
  useClearAdminCache,
  useDebugSiteStatus,
  useDebugSources,
  useRecheckDebugSources,
} from "./query";
import { discoverTools } from "./tool-catalog";

const Unavailable = () => {
  const t = useTranslations("admin.debug");

  return (
    <p className="text-muted-foreground ring-foreground/10 rounded-xl px-4 py-10 text-center text-sm ring-1">
      {t("unavailable")}
    </p>
  );
};

const useDebugArea = (tab: DebugSystemTab) => {
  const sources = useDebugSources();
  const area = debugHealth(sources).areas.find(entry => entry.id === tab);

  return { area, sources };
};

const SiteStatusSkeleton = () => (
  <div
    aria-hidden="true"
    className="bg-card text-card-foreground ring-border/60 flex flex-col rounded-xl p-1 ring-1"
  >
    <div className="flex items-center gap-3 px-3 py-2">
      <Skeleton className="size-10 rounded-lg" />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <Skeleton className="h-4 w-36" />
        <Skeleton className="h-3 w-52 max-w-full" />
      </div>
    </div>
    <Skeleton className="h-24 rounded-lg @lg/debug-panel:h-16" />
  </div>
);

const DebugSiteStatus = () => {
  const t = useTranslations("admin.system.site_status");
  const { canManage, canView, onSave, query } = useDebugSiteStatus();
  if (!canView) return null;
  if (query.isPending) return <SiteStatusSkeleton />;
  if (!query.data) {
    return (
      <Empty className="border" role="alert">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <PowerIcon aria-hidden="true" />
          </EmptyMedia>
          <EmptyTitle>{t("load_error.title")}</EmptyTitle>
          <EmptyDescription>{t("load_error.desc")}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button
            isLoading={query.isFetching}
            onClick={() => void query.refetch()}
            variant="outline"
          >
            <ArrowClockwiseIcon aria-hidden="true" />
            {t("retry")}
          </Button>
        </EmptyContent>
      </Empty>
    );
  }

  return (
    <SiteStatusFrame canManage={canManage} data={query.data} onSave={onSave} />
  );
};

export const DebugOverviewTab = () => {
  const sources = useDebugSources();
  const onClearCache = useClearAdminCache();
  const { isPending, recheck } = useRecheckDebugSources();

  return (
    <DebugOverview
      deletions={sources.deletions}
      health={debugHealth(sources)}
      isRechecking={isPending}
      onClearCache={onClearCache}
      onRecheck={recheck}
      siteStatus={<DebugSiteStatus />}
      updates={sources.updates}
      version={sources.installed?.core.version ?? null}
    />
  );
};

const DebugToolCatalog = () => {
  const t = useTranslations("admin.debug.tool_catalog");
  const userId = useAdminIdentity();
  const query = useQuery({
    enabled: userId !== null && typeof window !== "undefined",
    gcTime: 0,
    queryFn: async ({ signal }) => await discoverTools(signal),
    queryKey: [...adminQueryRoot("debug-tools"), userId],
    retry: false,
  });
  const tools = query.data;

  return (
    <Card>
      <CardHeader>
        <CardTitle
          className="flex flex-wrap items-center gap-2"
          render={<h2 />}
        >
          {t("title")}
          <Badge variant="info">{t("read_only")}</Badge>
        </CardTitle>
        <CardDescription>{t("desc")}</CardDescription>
        <CardAction>
          <Button
            aria-label={t("refresh")}
            isLoading={query.isFetching}
            onClick={() => void query.refetch()}
            variant="outline"
          >
            <ArrowClockwiseIcon aria-hidden="true" />
          </Button>
        </CardAction>
      </CardHeader>
      <CardPanel>
        {query.isFetching || query.isPending ? (
          <Skeleton className="m-4 h-16" />
        ) : query.isError ? (
          <p className="text-muted-foreground p-4" role="alert">
            {t("error")}
          </p>
        ) : typeof tools === "string" ? (
          <p className="text-muted-foreground p-4" role="status">
            {t(tools)}
          </p>
        ) : (
          <ToolCatalog
            labels={{
              empty: t("empty"),
              noInputs: t("no_inputs"),
              noMatches: t("no_matches"),
              required: t("required"),
              search: t("search"),
            }}
            tools={tools ?? []}
          />
        )}
      </CardPanel>
    </Card>
  );
};

export const DebugVitnodeTab = () => {
  const { area, sources } = useDebugArea("vitnode");

  return area && sources.installed ? (
    <div className="flex flex-col gap-6">
      <VitnodeSection
        area={area}
        installed={sources.installed}
        updates={sources.updates}
      />
      <DebugToolCatalog />
    </div>
  ) : (
    <Unavailable />
  );
};

export const DebugPluginsTab = () => {
  const { area, sources } = useDebugArea("plugins");

  return area && sources.installed ? (
    <PluginsSection
      area={area}
      installed={sources.installed}
      updates={sources.updates}
    />
  ) : (
    <Unavailable />
  );
};

export const DebugCacheTab = () => {
  const { area, sources } = useDebugArea("cache");
  const onClearCache = useClearAdminCache();

  return area && sources.integrations ? (
    <CacheSection
      area={area}
      integrations={sources.integrations}
      onClearCache={onClearCache}
    />
  ) : (
    <Unavailable />
  );
};

export const DebugServicesTab = () => {
  const { area, sources } = useDebugArea("services");

  return area && sources.integrations ? (
    <ServicesSection area={area} integrations={sources.integrations} />
  ) : (
    <Unavailable />
  );
};
