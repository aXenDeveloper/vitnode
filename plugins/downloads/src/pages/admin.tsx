import {
  ArchiveIcon,
  CertificateIcon,
  FileArrowUpIcon,
  PencilSimpleIcon,
  PlusIcon,
  ProhibitIcon,
  StorefrontIcon,
} from "@phosphor-icons/react/ssr";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { ConfirmActionAlertDialog } from "@vitnode/core/components/confirm-action/confirm-action-alert-dialog";
import { Badge } from "@vitnode/core/components/ui/badge";
import { Button, buttonVariants } from "@vitnode/core/components/ui/button";
import { Card, CardPanel } from "@vitnode/core/components/ui/card";
import { Input } from "@vitnode/core/components/ui/input";
import { PageTitle } from "@vitnode/core/components/ui/page-title";
import {
  requireAdminPermission,
  useAdminPermission,
  useAdminUser,
} from "@vitnode/core/tanstack/admin";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { defineAdminRoute } from "@vitnode/core/tanstack/plugin-routes";
import { lazy, useState } from "react";

import type { Edition, Grant, Resource } from "../schemas";

import { ReleaseRow } from "./edition";
import { Editor } from "./editor";
import { filterResources } from "./filter";
import { LicenseBadge } from "./license";
import {
  adminKey,
  Placeholder,
  plugin,
  RequestFailure,
  Results,
  useManage,
  useSave,
  useText,
} from "./shared";

const ResourceForm = lazy(async () => ({
  default: (await import("./admin-forms")).ResourceForm,
}));
const EditionForm = lazy(async () => ({
  default: (await import("./admin-forms")).EditionForm,
}));
const ReleaseForm = lazy(async () => ({
  default: (await import("./admin-forms")).ReleaseForm,
}));
const GrantForm = lazy(async () => ({
  default: (await import("./admin-forms")).GrantForm,
}));

const adminOptions = (userId: number | null) =>
  queryOptions({
    queryKey: [...adminKey, userId],
    queryFn: async () => {
      const res = await fetcher({
        plugin,
        module: "admin",
        method: "get",
        path: "/",
      });
      if (res.status !== 200) throw new RequestFailure(res.status);
      return res.json();
    },
    enabled: userId !== null,
    staleTime: 15_000,
  });

export const route = defineAdminRoute<undefined>({
  load: async ({ context: { queryClient, adminAccess } }) => {
    requireAdminPermission(adminAccess, {
      plugin,
      module: "resources",
      permission: "can_manage",
    });
    if (adminAccess.status === "granted")
      await queryClient
        .query(adminOptions(adminAccess.session.user.id))
        .catch(() => undefined);
    return undefined;
  },
  head: ({ t }) => ({ title: t("@vitnode/downloads.manage.title") }),
});

const GrantRow = ({ grant }: { grant: Grant }) => {
  const m = useManage();
  const t = useText();
  const save = useSave();
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div className="flex flex-wrap items-center gap-2 text-sm leading-relaxed">
        <span>
          {t("license", { id: grant.id })} · {m("member")} #{grant.userId}
        </span>
        <LicenseBadge grant={grant} />
      </div>
      {!grant.revoked && grant.source === "manual" && (
        <ConfirmActionAlertDialog
          description={m("revoke_desc")}
          onSubmit={async ({ onClose }) =>
            await save(
              fetcher({
                plugin,
                module: "admin",
                method: "post",
                path: "/revoke",
                args: { body: { grantId: grant.id } },
              }),
              m("revoked"),
              t("license", { id: grant.id }),
              onClose,
            )
          }
          textSubmit={m("revoke")}
          title={m("revoke_title", { id: grant.id })}
        >
          <Button
            className="h-auto min-h-10 max-w-full whitespace-normal"
            variant="destructive"
          >
            <ProhibitIcon aria-hidden weight="duotone" />
            {m("revoke")}
          </Button>
        </ConfirmActionAlertDialog>
      )}
    </li>
  );
};

const ManagedEdition = ({
  edition,
  grants,
  canSell,
}: {
  edition: Edition;
  grants: Grant[];
  canSell: boolean;
}) => {
  const m = useManage();
  const t = useText();
  const save = useSave();
  return (
    <div className="divide-y px-4 sm:px-5">
      <header className="flex flex-wrap items-center justify-between gap-3 py-4">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h3 className="font-semibold text-balance wrap-anywhere">
            {edition.name}
          </h3>
          <Badge variant={edition.free ? "success" : "outline"}>
            {t(edition.free ? "free" : "licensed")}
          </Badge>
        </div>
        <div className="flex flex-wrap gap-2">
          {canSell && !edition.free && (
            <HrefLink
              className={buttonVariants({ variant: "outline" })}
              href={`/admin/commerce/products?source=downloads:edition:${edition.id}`}
            >
              <StorefrontIcon aria-hidden weight="duotone" />
              {m("product")}
            </HrefLink>
          )}
          <Editor
            icon={<CertificateIcon aria-hidden weight="duotone" />}
            subtitle={edition.name}
            title={m("grant")}
          >
            {close => <GrantForm close={close} edition={edition} />}
          </Editor>
          <Editor
            icon={<FileArrowUpIcon aria-hidden weight="duotone" />}
            primary
            subtitle={edition.name}
            title={m("release")}
          >
            {close => <ReleaseForm close={close} edition={edition} />}
          </Editor>
        </div>
      </header>
      {edition.releases.length ? (
        <details>
          <summary className="cursor-pointer py-3 text-sm font-medium wrap-anywhere">
            {t("release_history")} · {edition.releases[0]?.version}
          </summary>
          <div className="divide-y">
            {edition.releases.map(release => (
              <ReleaseRow key={release.id} release={release}>
                {release.withdrawn ? (
                  <Badge variant="warning">{m("withdrawn")}</Badge>
                ) : (
                  <ConfirmActionAlertDialog
                    description={m("withdraw_desc")}
                    onSubmit={async ({ onClose }) =>
                      await save(
                        fetcher({
                          plugin,
                          module: "admin",
                          method: "post",
                          path: "/withdraw",
                          args: { body: { releaseId: release.id } },
                        }),
                        m("removed"),
                        release.filename,
                        onClose,
                      )
                    }
                    textSubmit={m("withdraw")}
                    title={m("withdraw_title", { version: release.version })}
                  >
                    <Button
                      className="h-auto min-h-10 max-w-full whitespace-normal"
                      variant="destructive"
                    >
                      <ArchiveIcon aria-hidden weight="duotone" />
                      {m("withdraw")}
                    </Button>
                  </ConfirmActionAlertDialog>
                )}
              </ReleaseRow>
            ))}
          </div>
        </details>
      ) : (
        <p className="text-muted-foreground py-3 text-sm">{t("no_releases")}</p>
      )}
      {grants.length > 0 && (
        <details>
          <summary className="cursor-pointer py-3 text-sm font-medium wrap-anywhere">
            {m("licenses")} <Badge count={grants.length} />
          </summary>
          <ul className="divide-y">
            {grants.map(grant => (
              <GrantRow grant={grant} key={grant.id} />
            ))}
          </ul>
        </details>
      )}
    </div>
  );
};

const Resources = ({
  items,
  grants,
  commerce,
}: {
  items: Resource[];
  grants: Grant[];
  commerce: boolean;
}) => {
  const t = useText();
  const m = useManage();
  const canSell = useAdminPermission({
    plugin: "@vitnode/commerce",
    module: "store",
    permission: "can_catalog",
  });
  const [search, setSearch] = useState("");
  if (!items.length) return <Placeholder title={m("resources_empty")} />;
  const filtered = filterResources(items, search);
  const byEdition = Map.groupBy(grants, grant => grant.editionId);
  return (
    <>
      <Input
        aria-label={t("search")}
        className="max-w-md"
        onChange={event => setSearch(event.target.value)}
        placeholder={t("search")}
        type="search"
        value={search}
      />
      {!filtered.length && <Placeholder title={t("no_results")} />}
      {filtered.map(item => (
        <Card key={item.id} render={<article />}>
          <CardPanel>
            <header className="bg-muted/40 text-foreground flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold text-balance wrap-anywhere">
                  {item.name}
                </h2>
                <Badge variant={item.published ? "success" : "secondary"}>
                  {m(item.published ? "published" : "draft")}
                </Badge>
              </div>
              <div className="flex flex-wrap gap-2">
                <Editor
                  icon={<PencilSimpleIcon aria-hidden weight="duotone" />}
                  subtitle={item.name}
                  title={m("edit")}
                >
                  {close => <ResourceForm close={close} item={item} />}
                </Editor>
                <Editor
                  icon={<PlusIcon aria-hidden />}
                  subtitle={item.name}
                  title={m("edition")}
                >
                  {close => <EditionForm close={close} resourceId={item.id} />}
                </Editor>
              </div>
            </header>
            {item.editions.length ? (
              item.editions.map(edition => (
                <ManagedEdition
                  canSell={commerce && canSell}
                  edition={edition}
                  grants={byEdition.get(edition.id) ?? []}
                  key={edition.id}
                />
              ))
            ) : (
              <p className="text-muted-foreground p-4 text-sm">
                {t("no_editions")}
              </p>
            )}
          </CardPanel>
        </Card>
      ))}
    </>
  );
};

const Admin = () => {
  const m = useManage();
  const query = useQuery(adminOptions(useAdminUser()?.id ?? null));
  return (
    <section className="mx-auto max-w-6xl p-4">
      <PageTitle desc={m("desc")} h1={m("title")}>
        <Editor icon={<PlusIcon aria-hidden />} primary title={m("new")}>
          {close => <ResourceForm close={close} />}
        </Editor>
      </PageTitle>
      <Results query={query}>{data => <Resources {...data} />}</Results>
    </section>
  );
};
export default Admin;
