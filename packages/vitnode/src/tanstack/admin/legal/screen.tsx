import type { LegalDocumentKind } from "@vitnode/api/lib/legal";

import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, useRouterState } from "@tanstack/react-router";
import {
  LEGAL_DOCUMENT_KINDS,
  legalDocumentPath,
} from "@vitnode/api/lib/legal";
import { ExternalLinkIcon, PencilIcon } from "lucide-react";
import React from "react";
import { useTranslations } from "use-intl";

import type { DataTableNavigation } from "@/components/table/navigation";

import { DataTableNavigationProvider } from "@/components/table/navigation";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PageTitle } from "@/components/ui/page-title";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  adminLegalDraftQueryOptions,
  adminLegalOverviewQueryOptions,
} from "@/views/admin/views/core/system/legal/legal-admin-query";
import { LegalEditor } from "@/views/admin/views/core/system/legal/legal-editor";
import { LegalStatusTiles } from "@/views/admin/views/core/system/legal/legal-status-tiles";
import { LegalVersionsTable } from "@/views/admin/views/core/system/legal/legal-versions-table";

import type { AdminTableNavigate } from "../table-search";
import type { AdminLegalEditorRouteData, AdminLegalRouteData } from "./route";
import type { AdminLegalVersionsSearch } from "./route-search";

import { RouteMessages } from "../../i18n/route-messages";
import { useAdminPermission } from "../permissions";
import { ADMIN_LEGAL_NAMESPACES } from "./namespaces";
import {
  ADMIN_LEGAL_TAB_PATHS,
  adminLegalEditorPath,
  adminLegalKindFromPath,
  adminLegalVersionsSearchFrom,
  adminLegalVersionsSearchParams,
} from "./route-search";

const LegalVersionSheet = React.lazy(async () => ({
  default: (
    await import("@/views/admin/views/core/system/legal/legal-version-sheet")
  ).LegalVersionSheet,
}));

const TabCount = ({ value }: { value: number }) => (
  <span className="bg-muted text-muted-foreground min-w-5 rounded-full px-1.5 text-center text-xs tabular-nums">
    {value}
  </span>
);

const LegalLayout = ({
  children,
  description,
  title,
}: AdminLegalRouteData & { children: React.ReactNode }) => {
  const t = useTranslations("admin.system.legal");
  const tKind = useTranslations("core.legal.kind");
  const { data } = useSuspenseQuery(adminLegalOverviewQueryOptions());
  const kind = useRouterState({
    select: state => adminLegalKindFromPath(state.location.pathname),
  });
  const canEdit = useAdminPermission({
    plugin: "@vitnode/core",
    module: "legal",
    permission: "can_edit",
  });
  const document = data.documents.find(item => item.kind === kind);
  const hasDraft =
    !!document &&
    document.draft.revision > 0 &&
    !document.draft.announcedVersion;

  return (
    <div className="flex flex-col">
      <header className="flex flex-col gap-4 border-b px-4 pt-4 sm:px-6 sm:pt-6">
        <PageTitle className="mb-0" desc={description} h1={title}>
          {document?.effective ? (
            <Button
              nativeButton={false}
              render={<Link target="_blank" to={legalDocumentPath(kind)} />}
              variant="outline"
            >
              <ExternalLinkIcon aria-hidden="true" />
              {t("public_page")}
            </Button>
          ) : null}
          {canEdit ? (
            <Button
              nativeButton={false}
              render={<Link to={adminLegalEditorPath(kind)} />}
            >
              <PencilIcon aria-hidden="true" />
              {hasDraft ? t("edit_draft") : t("start_draft")}
            </Button>
          ) : null}
        </PageTitle>

        <Tabs className="min-w-0" value={kind}>
          <TabsList className="h-11" variant="line">
            {LEGAL_DOCUMENT_KINDS.map(item => (
              <TabsTrigger
                className="px-3"
                key={item}
                nativeButton={false}
                render={<Link to={ADMIN_LEGAL_TAB_PATHS[item]} />}
                value={item}
              >
                {tKind(item)}
                <TabCount
                  value={
                    data.documents.find(entry => entry.kind === item)?.versions
                      .length ?? 0
                  }
                />
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </header>

      <div className="min-w-0 p-4 sm:p-6">{children}</div>
    </div>
  );
};

/** AdminCP → System → Legal documents: the header and one tab per document. */
export const AdminLegalLayoutContent = (
  props: AdminLegalRouteData & { children: React.ReactNode },
) => (
  <RouteMessages namespaces={ADMIN_LEGAL_NAMESPACES}>
    <LegalLayout {...props} />
  </RouteMessages>
);

const LegalDocumentTab = ({
  kind,
  navigate,
  search,
}: {
  kind: LegalDocumentKind;
  navigate: AdminTableNavigate<AdminLegalVersionsSearch>;
  search: AdminLegalVersionsSearch;
}) => {
  const t = useTranslations("admin.system.legal");
  const tKind = useTranslations("core.legal.kind");
  const { data } = useSuspenseQuery(adminLegalOverviewQueryOptions());
  const [opened, setOpened] = React.useState<null | number>(null);
  const [sheetOpen, setSheetOpen] = React.useState(false);
  const openVersion = (version: number) => {
    setOpened(version);
    setSheetOpen(true);
  };
  const navigation = React.useMemo<DataTableNavigation>(
    () => ({
      navigate: async nextSearch => {
        await navigate({
          resetScroll: false,
          search: adminLegalVersionsSearchFrom(nextSearch),
        });
      },
      searchParams: adminLegalVersionsSearchParams(search),
    }),
    [navigate, search],
  );
  const document = data.documents.find(item => item.kind === kind);
  if (!document) return null;

  return (
    <div className="flex flex-col gap-10">
      <section aria-label={tKind(kind)} className="flex flex-col gap-4">
        {data.emailConfigured ? null : (
          <Alert variant="warning">
            <AlertTitle>{t("no_email_title")}</AlertTitle>
            <AlertDescription>{t("no_email_desc")}</AlertDescription>
          </Alert>
        )}
        <LegalStatusTiles
          document={document}
          onOpenVersion={openVersion}
          serverNow={data.serverNow}
        />
      </section>
      <section
        aria-labelledby={`legal-versions-${kind}`}
        className="flex flex-col gap-4"
      >
        <h2
          className="flex items-baseline gap-2 text-lg font-semibold text-balance"
          id={`legal-versions-${kind}`}
        >
          {t("history")}
          <span className="text-muted-foreground text-sm font-normal tabular-nums">
            {document.versions.length}
          </span>
        </h2>
        <DataTableNavigationProvider value={navigation}>
          <LegalVersionsTable
            document={document}
            onOpenVersion={openVersion}
            query={search}
          />
        </DataTableNavigationProvider>
      </section>
      {opened === null ? null : (
        <React.Suspense fallback={null}>
          <LegalVersionSheet
            kind={kind}
            onClose={() => {
              setSheetOpen(false);
            }}
            onClosed={() => {
              setOpened(null);
            }}
            open={sheetOpen}
            version={opened}
          />
        </React.Suspense>
      )}
    </div>
  );
};

/** One document's tab: its state as tiles and its versions in a data table. */
export const AdminLegalDocumentRouteContent = (props: {
  kind: LegalDocumentKind;
  navigate: AdminTableNavigate<AdminLegalVersionsSearch>;
  search: AdminLegalVersionsSearch;
}) => (
  <RouteMessages namespaces={ADMIN_LEGAL_NAMESPACES}>
    <LegalDocumentTab {...props} />
  </RouteMessages>
);

const PrivacyCrumbLabel = () => {
  const t = useTranslations("core.legal.kind");

  return <>{t("privacy")}</>;
};

/** The Privacy Policy tab's breadcrumb. */
export const AdminLegalPrivacyCrumb = () => (
  <RouteMessages namespaces={ADMIN_LEGAL_NAMESPACES}>
    <PrivacyCrumbLabel />
  </RouteMessages>
);

/** AdminCP → System → Legal documents → one document's draft. */
export const AdminLegalEditorRouteContent = ({
  kind,
}: AdminLegalEditorRouteData) => {
  const { data: overview } = useSuspenseQuery(adminLegalOverviewQueryOptions());
  const { data: draft } = useSuspenseQuery(adminLegalDraftQueryOptions(kind));

  return (
    <RouteMessages namespaces={ADMIN_LEGAL_NAMESPACES}>
      <div className="flex flex-col gap-6 px-4 py-6 sm:px-6">
        <LegalEditor draft={draft} kind={kind} overview={overview} />
      </div>
    </RouteMessages>
  );
};
