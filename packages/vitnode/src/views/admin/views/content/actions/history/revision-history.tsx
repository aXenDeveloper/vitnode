import type { ContentId } from "@vitnode/api/content/ids";

import {
  ArrowDownIcon,
  ClockCounterClockwiseIcon,
} from "@phosphor-icons/react/ssr";
import { useInfiniteQuery } from "@tanstack/react-query";
import { CONTENT_PERMISSIONS } from "@vitnode/api/content/const";
import React from "react";
import { useTranslations } from "use-intl";

import type { ContentFormSpec } from "@/content/admin/spec";

import { useLanguages } from "@/components/languages-provider";
import { useAdminStaffPermission } from "@/components/staff-permission/provider";
import { Button } from "@/components/ui/button";

import { useContentFormNavigation } from "../../form/navigation";
import { ContentPanelError, ContentPanelSkeleton } from "../content-panel";
import {
  contentRevisionHistoryQueryOptions,
  flattenContentRevisionPages,
} from "../editorial-query";
import { useContentEditorialTransport } from "../editorial-transport";
import { RevisionRow } from "./revision-row";

interface RevisionHistoryProps {
  contentTypeId: string;
  currentVersion: number;
  id: ContentId;
  permissionModule: string;
  pluginId: string;
  singular: string;
  spec: ContentFormSpec;
  title: string;
}

const HistoryNotice = ({ children }: { children: React.ReactNode }) => (
  <div className="flex flex-col items-center gap-3 py-10 text-center">
    {children}
  </div>
);

export const RevisionHistory = ({
  locales,
  ...props
}: RevisionHistoryProps & { locales?: string[] }) => {
  const t = useTranslations("core.content.history");
  const [selected, setSelected] = React.useState<string>();
  const languages = useLanguages();
  const defaultLocale = props.spec.defaultLocale;
  const options = [
    ...new Set([...(defaultLocale ? [defaultLocale] : []), ...(locales ?? [])]),
  ];
  const locale =
    selected ??
    (locales?.length && !locales.includes(defaultLocale ?? "")
      ? locales[0]
      : defaultLocale) ??
    "";
  return (
    <>
      {options.length > 0 ? (
        <div className="mb-4 flex flex-wrap gap-2">
          {[...options, ""].map(code => (
            <Button
              key={code}
              type="button"
              aria-pressed={locale === code}
              variant={locale === code ? "default" : "outline"}
              onClick={() => setSelected(code)}
            >
              {code
                ? (languages.find(language => language.code === code)?.name ??
                  code)
                : t("shared")}
            </Button>
          ))}
        </div>
      ) : null}
      <RevisionTimeline key={locale} {...props} locale={locale || undefined} />
    </>
  );
};

const RevisionTimeline = ({
  locale,
  contentTypeId,
  currentVersion,
  id,
  permissionModule,
  pluginId,
  singular,
  spec,
  title,
}: RevisionHistoryProps & { locale?: string }) => {
  const t = useTranslations("core.content.history");
  const transport = useContentEditorialTransport();
  const { refresh } = useContentFormNavigation();
  const canRestore = useAdminStaffPermission({
    module: permissionModule,
    permission: CONTENT_PERMISSIONS.restore,
    plugin: pluginId,
  });

  const history = useInfiniteQuery(
    contentRevisionHistoryQueryOptions({
      contentTypeId,
      itemId: id,
      listRevisions: transport.listRevisions,
      locale,
    }),
  );

  if (history.isPending) {
    return <ContentPanelSkeleton />;
  }

  const nextPageFailed =
    history.isFetchNextPageError && !history.isFetchingNextPage;

  if (!history.data || history.isRefetchError) {
    return (
      <ContentPanelError
        description={t("list_load_failed")}
        isRetrying={history.isFetching}
        onRetry={() => void history.refetch()}
      />
    );
  }

  const edges = flattenContentRevisionPages(history.data.pages);

  const version = Math.max(locale ? 0 : currentVersion, edges[0]?.version ?? 0);

  if (edges.length === 0) {
    return (
      <HistoryNotice>
        <span className="bg-muted text-muted-foreground flex size-11 items-center justify-center rounded-full">
          <ClockCounterClockwiseIcon
            aria-hidden
            className="size-5"
            weight="duotone"
          />
        </span>
        <p className="text-muted-foreground max-w-xs text-sm text-balance">
          {t("empty")}
        </p>
      </HistoryNotice>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col">
        {edges.map((revision, index) => (
          <RevisionRow
            canRestore={canRestore}
            contentTypeId={contentTypeId}
            currentVersion={version}
            id={id}
            locale={locale}
            isCurrent={index === 0}
            key={revision.id}
            onPreviousNeeded={() => void history.fetchNextPage()}
            // `settled` invalidated the timeline; this is the rest of the screen.
            onRestored={refresh}
            previousFailed={nextPageFailed}
            previousId={
              edges[index + 1]?.id ?? (history.hasNextPage ? undefined : null)
            }
            revision={revision}
            singular={singular}
            spec={spec}
            title={title}
          />
        ))}
      </ul>

      {nextPageFailed ? (
        <p className="text-destructive text-center text-sm" role="alert">
          {t("list_load_failed")}
        </p>
      ) : null}

      {history.hasNextPage ? (
        <Button
          className="self-center"
          isLoading={history.isFetchingNextPage}
          onClick={() => {
            void history.fetchNextPage();
          }}
          size="sm"
          type="button"
          variant="outline"
        >
          <ArrowDownIcon aria-hidden />
          {t("load_more")}
        </Button>
      ) : null}
    </div>
  );
};
