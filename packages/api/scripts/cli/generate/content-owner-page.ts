import type { PageOptions } from "./content-pages";

export const contentOwnerPage = ({
  definition,
  definitionPath,
  manifest,
  module,
  namespace,
  pages,
  path,
}: PageOptions) => {
  const edit = pages.has("edit")
    ? `            {item.canEdit && <HrefLink className={buttonVariants({ variant: "outline" })} href={"${path}/" + item.id + "/edit"}>
              <PencilSimpleIcon aria-hidden weight="duotone" />{t("edit")}
            </HrefLink>}`
    : "";

  return `import { ArrowClockwiseIcon, ArrowLeftIcon, ArrowRightIcon, ${edit ? "PencilSimpleIcon, " : ""}TrashIcon } from "@phosphor-icons/react/ssr";
import { ConfirmActionAlertDialog } from "@vitnode/core/components/confirm-action/confirm-action-alert-dialog";
import { Button${edit ? ", buttonVariants" : ""} } from "@vitnode/core/components/ui/button";
import { PageTitle } from "@vitnode/core/components/ui/page-title";
import { parseContentIdOf } from "@vitnode/core/content";
import { definePluginRoute, type PluginRoutePageProps } from "@vitnode/core/routing";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
${edit ? 'import { HrefLink } from "@vitnode/core/tanstack/link";' : ""}
import { useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { ${definition} } from "${definitionPath}";
import { manifest } from "${manifest}";

const load = async (page: number) => {
  const response = await fetcher({
    plugin: manifest.id, module: "${module}", method: "get", path: "/owner/items",
    args: { query: { page: String(page) } },
  });
  if (response.status !== 200) throw new Error("Loading your submissions failed.");

  return { ...await response.json(), page };
};

type Data = Awaited<ReturnType<typeof load>>;

export const route = definePluginRoute({
  load: async () => await load(1),
  head: ({ t }) => ({ title: t("${namespace}.pages.mine"), robots: "noindex, nofollow" }),
});

const OwnerPage = ({ loaderData }: PluginRoutePageProps<Data>) => {
  const t = useTranslations("${namespace}.pages");
  const [data, setData] = useState(loaderData);
  const [busy, setBusy] = useState(false);

  const refresh = async (page: number) => {
    setBusy(true);
    try {
      setData(await load(page));
    } catch {
      toast.error(t("reload_error"));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (raw: string, close: () => void) => {
    const id = parseContentIdOf(${definition}, raw);
    if (id === null || busy) return;
    setBusy(true);
    try {
      const result = await fetcher({
        plugin: manifest.id, module: "${module}", method: "post", path: "/{id}/delete",
        args: { params: { id } },
      });
      if (result.status !== 200) {
        toast.error(t("delete_error"));
        return;
      }
      close();
      toast.success(t("deleted"));
      const remaining = data.items.filter(item => item.id !== raw);
      setData({ ...data, items: remaining });
      await refresh(!remaining.length && !data.hasMore ? Math.max(1, data.page - 1) : data.page);
    } catch {
      toast.error(t("delete_error"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="container mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8" aria-busy={busy}>
      <PageTitle back={{ href: "${pages.has("list") ? path : "/"}", label: t("back") }} h1={t("mine")}>
        <Button variant="outline" disabled={busy} onClick={() => refresh(data.page)}>
          <ArrowClockwiseIcon aria-hidden />{t("refresh")}
        </Button>
      </PageTitle>
      {!data.items.length && <p role="status">{t("mine_empty")}</p>}
      <ul className="divide-y">
        {data.items.map(item => (
          <li key={item.id} className="flex flex-wrap items-center gap-3 py-4">
            <div className="min-w-0 flex-1 basis-52">
              <h2 className="font-medium wrap-anywhere">{item.title ?? item.id}</h2>
              <p className="text-muted-foreground text-sm">
                {t(item.published ? "live" : "draft")}
                {item.pending && <> · {t("pending")}</>}
              </p>
            </div>
${edit}
            {item.canDelete && <ConfirmActionAlertDialog
              title={t("delete_title", { title: item.title ?? item.id })}
              description={t("delete_description")}
              textSubmit={t("delete")}
              onSubmit={async ({ onClose }) => await remove(item.id, onClose)}
            >
              <Button disabled={busy} variant="destructive"><TrashIcon aria-hidden weight="duotone" />{t("delete")}</Button>
            </ConfirmActionAlertDialog>}
          </li>
        ))}
      </ul>
      {(data.page > 1 || data.hasMore) && <nav aria-label={t("pagination")} className="flex flex-wrap justify-between gap-2">
        <Button disabled={busy || data.page === 1} variant="outline" onClick={() => refresh(data.page - 1)}>
          <ArrowLeftIcon aria-hidden />{t("previous")}
        </Button>
        <Button disabled={busy || !data.hasMore} variant="outline" onClick={() => refresh(data.page + 1)}>
          <ArrowRightIcon aria-hidden />{t("next")}
        </Button>
      </nav>}
    </div>
  );
};

export default OwnerPage;
`;
};
